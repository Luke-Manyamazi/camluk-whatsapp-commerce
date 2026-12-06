import type pg from "pg";
import { EngineError, type Queryable, withTransaction } from "../db.js";
import { assertApprovedPayload } from "../governance/approvals.js";
import { recordAudit } from "../governance/audit.js";
import type { CampaignPayload } from "../growth/campaigns.js";
import { startWorkflow } from "../integrations/n8n/executions.js";
import {
  composeOutreachText,
  messageContentHash,
  newUnsubscribeToken,
  unsubscribeUrl,
} from "./content.js";
import { loadOutreachSettings } from "./settings.js";

export interface OutreachSenderOptions {
  /** OUTREACH_ENABLED=true on the server: the global switch above every business's. */
  globallyEnabled: boolean;
  /** n8n is configured, so dispatched sends can actually leave. */
  n8nReady: boolean;
  from: string | null;
  replyTo?: string | null;
  publicApiUrl: string | null;
  /** Injectable clock for tests. */
  now?: () => Date;
  maxPerTick?: number;
}

interface ClaimedMessage {
  id: string;
  business_id: string;
  campaign_id: string;
  campaign_prospect_id: string;
  prospect_company_id: string;
  contact_id: string | null;
  to_email: string;
  subject: string;
  body: string;
  content_hash: string;
  approval_id: string | null;
  approved_payload_hash: string | null;
  stage: string;
}

/**
 * Claims the next message that may be sent now: campaign active, outreach enabled for
 * the business, inside its sending window and days, under the campaign's daily and total
 * limits. One message per transaction, so limits hold with several workers.
 */
async function claimNext(tx: Queryable, now: Date): Promise<ClaimedMessage | null> {
  const { rows } = await tx.query<ClaimedMessage>(
    `select m.id, m.business_id, m.campaign_id, m.campaign_prospect_id, m.prospect_company_id,
            m.contact_id, m.to_email, m.subject, m.body, m.content_hash,
            c.approval_id, c.approved_payload_hash, cp.stage
       from public.outreach_messages m
       join public.prospect_campaigns c on c.business_id = m.business_id and c.id = m.campaign_id
       join public.campaign_prospects cp
         on cp.business_id = m.business_id and cp.id = m.campaign_prospect_id
       join public.business_outreach_settings s on s.business_id = m.business_id
      where m.status = 'scheduled' and m.scheduled_for <= $1
        and c.status = 'active' and s.enabled
        and (extract(isodow from $1 at time zone s.timezone)::int % 7) = any(s.send_days)
        and extract(hour from $1 at time zone s.timezone) >= s.window_start_hour
        and extract(hour from $1 at time zone s.timezone) < s.window_end_hour
        and (select count(*) from public.outreach_messages d
              where d.business_id = m.business_id and d.campaign_id = m.campaign_id
                and d.dispatched_at >= (date_trunc('day', $1 at time zone s.timezone) at time zone s.timezone)
            ) < c.daily_send_limit
        and (select count(*) from public.outreach_messages t
              where t.business_id = m.business_id and t.campaign_id = m.campaign_id
                and t.dispatched_at is not null) < c.total_send_limit
      order by m.scheduled_for, m.created_at
      limit 1
      for update of m skip locked`,
    [now.toISOString()],
  );
  return rows[0] ?? null;
}

async function cancel(tx: Queryable, message: ClaimedMessage, reason: string) {
  await tx.query(
    `update public.outreach_messages set status = 'cancelled', status_reason = $2 where id = $1`,
    [message.id, reason],
  );
  await recordAudit(tx, {
    businessId: message.business_id,
    actorType: "system",
    action: "outreach.blocked",
    targetType: "outreach_message",
    targetId: message.id,
    approvalId: message.approval_id,
    metadata: { reason },
  });
}

/** Why a message may not be sent, or null when every check passes. */
async function sendBlocker(tx: Queryable, message: ClaimedMessage): Promise<string | null> {
  if (message.stage !== "approved" && message.stage !== "contacted") {
    return `prospect is ${message.stage}`;
  }
  if (!message.approval_id || !message.approved_payload_hash) return "campaign has no approval";
  let payload: CampaignPayload;
  try {
    const approvalRow = await tx.query<{ payload: CampaignPayload }>(
      "select payload from public.approval_requests where business_id = $1 and id = $2",
      [message.business_id, message.approval_id],
    );
    payload = approvalRow.rows[0]?.payload;
    // The stored approval must still hash to what was approved, and be approved.
    const approval = await assertApprovedPayload(
      tx,
      message.business_id,
      message.approval_id,
      payload,
    );
    if (approval.payload_hash !== message.approved_payload_hash) return "approval hash mismatch";
  } catch (error) {
    return error instanceof EngineError ? error.message : "approval check failed";
  }
  const recipient = payload.recipients.find(
    (item) =>
      item.prospectId === message.prospect_company_id && item.contactId === message.contact_id,
  );
  if (!recipient) return "recipient is not in the approved audience";
  const approvedHash = messageContentHash({
    to: recipient.email,
    subject: recipient.subject,
    body: recipient.body,
  });
  const actualHash = messageContentHash({
    to: message.to_email,
    subject: message.subject,
    body: message.body,
  });
  if (approvedHash !== actualHash || actualHash !== message.content_hash) {
    return "content differs from what was approved";
  }
  const suppressed = await tx.query(
    `select 1 from public.suppression_entries x
       join public.prospect_companies p on p.business_id = x.business_id and p.id = $3
      where x.business_id = $1
        and ((x.type = 'email' and x.value_normalized = lower($2))
          or (x.type = 'domain' and x.value_normalized = split_part(lower($2), '@', 2))
          or (x.type = 'domain' and x.value_normalized = p.primary_domain))
      limit 1`,
    [message.business_id, message.to_email, message.prospect_company_id],
  );
  if (suppressed.rowCount) return "recipient is suppressed";
  return null;
}

/**
 * Sends due approved messages through n8n. Does nothing unless outreach is switched on
 * globally (OUTREACH_ENABLED), n8n and the sender address are configured, and the
 * business has enabled outreach. Returns the number of messages handed to n8n.
 */
export async function dispatchOutreach(
  db: pg.Pool,
  options: OutreachSenderOptions,
): Promise<number> {
  if (!options.globallyEnabled || !options.n8nReady || !options.from || !options.publicApiUrl) {
    return 0;
  }
  const now = options.now?.() ?? new Date();
  const max = options.maxPerTick ?? 20;
  let dispatched = 0;

  for (let i = 0; i < max; i++) {
    const handled = await withTransaction(db, async (tx) => {
      const message = await claimNext(tx, now);
      if (!message) return "none" as const;

      const blocker = await sendBlocker(tx, message);
      if (blocker) {
        await cancel(tx, message, blocker);
        return "blocked" as const;
      }

      const { settings } = await loadOutreachSettings(tx, message.business_id);
      const { token, hash } = newUnsubscribeToken();
      const link = unsubscribeUrl(options.publicApiUrl!, token);
      const testDelivery = settings.testMode;
      const to = testDelivery ? settings.testRecipient : message.to_email;
      if (!to) {
        await cancel(tx, message, "test mode has no test recipient");
        return "blocked" as const;
      }
      const execution = await startWorkflow(tx, {
        businessId: message.business_id,
        workflowKey: "send_email",
        subjectType: "outreach_message",
        subjectId: message.id,
        input: {
          from: options.from,
          to,
          subject: testDelivery
            ? `[TEST for ${message.to_email}] ${message.subject}`
            : message.subject,
          text: composeOutreachText({
            body: message.body,
            senderName: settings.senderName,
            postalAddress: settings.postalAddress,
            unsubscribeUrl: link,
          }),
          ...(options.replyTo ? { replyTo: options.replyTo } : {}),
          headers: {
            "List-Unsubscribe": `<${link}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
          purpose: testDelivery ? "outreach_test" : "outreach",
        },
      });
      await tx.query(
        `update public.outreach_messages
            set status = 'sending', dispatched_at = $2, unsubscribe_token_hash = $3,
                workflow_execution_id = $4, test_delivery = $5
          where id = $1`,
        [message.id, now.toISOString(), hash, execution.id, testDelivery],
      );
      await recordAudit(tx, {
        businessId: message.business_id,
        actorType: "system",
        action: "outreach.dispatched",
        targetType: "outreach_message",
        targetId: message.id,
        approvalId: message.approval_id,
        metadata: { campaignId: message.campaign_id, testDelivery },
      });
      return "dispatched" as const;
    });
    if (handled === "none") break;
    if (handled === "dispatched") dispatched += 1;
  }
  return dispatched;
}
