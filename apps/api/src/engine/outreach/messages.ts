import type { Queryable } from "../db.js";
import type { ApprovalRequest } from "../governance/approvals.js";
import { recordAudit } from "../governance/audit.js";
import type { CampaignPayload } from "../growth/campaigns.js";
import { messageContentHash } from "./content.js";

/**
 * Turns an approved campaign into scheduled messages, one per approved recipient, with
 * exactly the approved address, subject and body. Runs in the approval transaction.
 */
export async function createMessagesForApprovedCampaign(
  db: Queryable,
  approval: ApprovalRequest,
): Promise<number> {
  if (approval.action_type !== "campaign_launch" || approval.status !== "approved") return 0;
  const payload = approval.payload as CampaignPayload;
  const { rows: prospects } = await db.query<{
    id: string;
    prospect_company_id: string;
    contact_id: string | null;
    pitch_draft_id: string | null;
  }>(
    `select cp.id, cp.prospect_company_id, cp.contact_id, cp.pitch_draft_id
       from public.campaign_prospects cp
       join public.prospect_campaigns c on c.business_id = cp.business_id and c.id = cp.campaign_id
      where cp.business_id = $1 and cp.campaign_id = $2 and cp.stage = 'approved'
        and c.approval_id = $3 and c.status = 'approved'`,
    [approval.business_id, payload.campaignId, approval.id],
  );

  let created = 0;
  for (const prospect of prospects) {
    const recipient = payload.recipients.find(
      (item) =>
        item.prospectId === prospect.prospect_company_id && item.contactId === prospect.contact_id,
    );
    if (!recipient) continue;
    const result = await db.query(
      `insert into public.outreach_messages
         (business_id, campaign_id, campaign_prospect_id, prospect_company_id, contact_id,
          pitch_draft_id, step, to_email, subject, body, content_hash)
       values ($1, $2, $3, $4, $5, $6, 0, $7, $8, $9, $10)
       on conflict (campaign_prospect_id, step) do nothing`,
      [
        approval.business_id,
        payload.campaignId,
        prospect.id,
        prospect.prospect_company_id,
        prospect.contact_id,
        prospect.pitch_draft_id,
        recipient.email,
        recipient.subject,
        recipient.body,
        messageContentHash({
          to: recipient.email,
          subject: recipient.subject,
          body: recipient.body,
        }),
      ],
    );
    created += result.rowCount ?? 0;
  }

  if (created > 0) {
    await db.query(
      `update public.prospect_campaigns set status = 'active'
        where business_id = $1 and id = $2 and status = 'approved'`,
      [approval.business_id, payload.campaignId],
    );
    await recordAudit(db, {
      businessId: approval.business_id,
      actorType: "system",
      action: "outreach.scheduled",
      targetType: "prospect_campaign",
      targetId: payload.campaignId,
      approvalId: approval.id,
      metadata: { messages: created },
    });
  }
  return created;
}

/** Stops every message still waiting for an address (opt-out, bounce, complaint). */
export async function cancelScheduledForEmail(
  db: Queryable,
  businessId: string,
  email: string,
  reason: string,
): Promise<number> {
  const result = await db.query(
    `update public.outreach_messages set status = 'cancelled', status_reason = $3
      where business_id = $1 and lower(to_email) = lower($2) and status = 'scheduled'`,
    [businessId, email, reason],
  );
  return result.rowCount ?? 0;
}

/** Stops the rest of one prospect's sequence in a campaign (any reply ends it). */
export async function cancelScheduledForCampaignProspect(
  db: Queryable,
  businessId: string,
  campaignProspectId: string,
  reason: string,
): Promise<number> {
  const result = await db.query(
    `update public.outreach_messages set status = 'cancelled', status_reason = $3
      where business_id = $1 and campaign_prospect_id = $2 and status = 'scheduled'`,
    [businessId, campaignProspectId, reason],
  );
  return result.rowCount ?? 0;
}

/** Records the email as never to be contacted again (idempotent). */
export async function suppressEmail(
  db: Queryable,
  businessId: string,
  email: string,
  reason: "opt_out" | "bounce" | "complaint" | "manual",
  source: string,
): Promise<void> {
  await db.query(
    `insert into public.suppression_entries (business_id, type, value_normalized, reason, source)
     values ($1, 'email', lower($2), $3, $4)
     on conflict (business_id, type, value_normalized) do nothing`,
    [businessId, email.trim(), reason, source],
  );
}
