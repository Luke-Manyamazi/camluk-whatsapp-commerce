import type pg from "pg";
import { z } from "zod";
import { type Queryable, withTransaction } from "../db.js";
import { recordAudit } from "../governance/audit.js";
import { classifyReply, type ReplyClassifier } from "./classify.js";
import {
  cancelScheduledForCampaignProspect,
  cancelScheduledForEmail,
  suppressEmail,
} from "./messages.js";
import { promoteToCrm } from "./promote.js";

export const inboundEventSchema = z
  .object({
    /** Stable id from the source (mailbox Message-ID or provider event id): dedupes retries. */
    id: z.string().trim().min(1).max(300),
    type: z.enum(["reply", "bounce", "complaint", "delivered"]),
    from: z.string().trim().max(320).optional(),
    to: z.string().trim().max(320).optional(),
    subject: z.string().max(1000).optional(),
    text: z.string().max(100_000).optional(),
    providerMessageId: z.string().trim().max(200).optional(),
    receivedAt: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

export const inboundBatchSchema = z
  .object({
    businessId: z.string().uuid(),
    events: z.array(inboundEventSchema).min(1).max(50),
  })
  .strict();

export type InboundEvent = z.infer<typeof inboundEventSchema>;

interface MatchedMessage {
  id: string;
  campaign_id: string;
  campaign_prospect_id: string;
  prospect_company_id: string;
  to_email: string;
  test_delivery: boolean;
}

function emailAddress(value: string | undefined): string | null {
  if (!value) return null;
  const match = value.match(/<([^<>@\s]+@[^<>@\s]+)>/) ?? value.match(/([^<>\s"']+@[^<>\s"']+)/);
  return match ? match[1].toLowerCase() : null;
}

/**
 * Finds the sent message an event is about, only within the business the signed batch is
 * for: by provider message id, then the exact address we wrote to, then the same domain
 * (a person answering a message sent to info@).
 */
async function matchMessage(
  db: Queryable,
  businessId: string,
  event: InboundEvent,
): Promise<MatchedMessage | null> {
  const columns = `id, campaign_id, campaign_prospect_id, prospect_company_id, to_email, test_delivery`;
  if (event.providerMessageId) {
    const { rows } = await db.query<MatchedMessage>(
      `select ${columns} from public.outreach_messages
        where business_id = $1 and provider_message_id = $2 limit 1`,
      [businessId, event.providerMessageId],
    );
    if (rows[0]) return rows[0];
  }
  const from = emailAddress(event.from);
  if (!from || event.type !== "reply") return null;
  const exact = await db.query<MatchedMessage>(
    `select ${columns} from public.outreach_messages
      where business_id = $1 and lower(to_email) = $2 and status in ('sent', 'unconfirmed')
        and not test_delivery
      order by sent_at desc nulls last limit 1`,
    [businessId, from],
  );
  if (exact.rows[0]) return exact.rows[0];
  const domain = from.split("@")[1];
  const sameDomain = await db.query<MatchedMessage>(
    `select ${columns} from public.outreach_messages
      where business_id = $1 and split_part(lower(to_email), '@', 2) = $2
        and status in ('sent', 'unconfirmed') and not test_delivery
        and sent_at > now() - interval '90 days'
      order by sent_at desc nulls last limit 1`,
    [businessId, domain],
  );
  return sameDomain.rows[0] ?? null;
}

const STAGE_FOR_REPLY: Record<string, string> = {
  interested: "replied",
  not_now: "replied",
  wrong_person: "replied",
  needs_review: "replied",
  not_interested: "lost",
  unsubscribe: "opted_out",
};

export interface IngestResult {
  received: number;
  recorded: number;
  duplicates: number;
  unmatched: number;
}

/** Records and acts on a signed batch of inbound events for one business. */
export async function ingestInboundEvents(
  db: pg.Pool,
  businessId: string,
  events: InboundEvent[],
  classifier: ReplyClassifier | null,
): Promise<IngestResult> {
  const result: IngestResult = {
    received: events.length,
    recorded: 0,
    duplicates: 0,
    unmatched: 0,
  };
  for (const event of events) {
    // Only replies to our own (non-test) messages are classified: unrelated mail in the
    // reply mailbox never reaches a model. Classification runs outside the transaction.
    const preMatch = event.type === "reply" ? await matchMessage(db, businessId, event) : null;
    const reply = { subject: event.subject ?? "", text: event.text ?? "" };
    const classified =
      preMatch && !preMatch.test_delivery ? await classifyReply(reply, classifier) : null;

    await withTransaction(db, async (tx) => {
      const message = await matchMessage(tx, businessId, event);
      if (!message) result.unmatched += 1;
      const from = emailAddress(event.from);
      const classification = classified?.classification ?? null;
      const inserted = await tx.query<{ id: string }>(
        `insert into public.outreach_events
           (business_id, message_id, campaign_id, prospect_company_id, type, from_email, subject,
            body_excerpt, classification, classified_by, handled, external_ref, received_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, coalesce($13::timestamptz, now()))
         on conflict (business_id, external_ref) do nothing
         returning id`,
        [
          businessId,
          message?.id ?? null,
          message?.campaign_id ?? null,
          message?.prospect_company_id ?? null,
          event.type,
          from,
          event.subject?.slice(0, 300) ?? null,
          event.text ? event.text.slice(0, 2000) : null,
          classification,
          classified?.by ?? null,
          // Interested and unclear replies wait for a person; the rest are handled here.
          !(classification === "interested" || classification === "needs_review"),
          event.id,
          event.receivedAt ?? null,
        ],
      );
      if (!inserted.rows[0]) {
        result.duplicates += 1;
        return;
      }
      result.recorded += 1;
      if (!message || message.test_delivery) return;

      if (event.type === "bounce" || event.type === "complaint") {
        await tx.query(
          `update public.outreach_messages set status = $2 where business_id = $1 and id = $3`,
          [businessId, event.type === "bounce" ? "bounced" : "complained", message.id],
        );
        await suppressEmail(tx, businessId, message.to_email, event.type, `provider_${event.type}`);
        await cancelScheduledForEmail(tx, businessId, message.to_email, event.type);
        await tx.query(
          `update public.campaign_prospects set stage = $3 where business_id = $1 and id = $2`,
          [
            businessId,
            message.campaign_prospect_id,
            event.type === "bounce" ? "excluded" : "opted_out",
          ],
        );
      }

      if (event.type === "reply" && classification && classification !== "auto_reply") {
        // Any real reply ends the sequence for this prospect.
        await cancelScheduledForCampaignProspect(
          tx,
          businessId,
          message.campaign_prospect_id,
          "replied",
        );
        await tx.query(
          `update public.campaign_prospects set stage = $3 where business_id = $1 and id = $2`,
          [businessId, message.campaign_prospect_id, STAGE_FOR_REPLY[classification] ?? "replied"],
        );
        if (classification === "unsubscribe") {
          await suppressEmail(tx, businessId, message.to_email, "opt_out", "reply");
          if (from && from !== message.to_email.toLowerCase()) {
            await suppressEmail(tx, businessId, from, "opt_out", "reply");
          }
          await cancelScheduledForEmail(tx, businessId, message.to_email, "opted out");
        }
        if (classification === "interested") {
          await promoteToCrm(tx, {
            businessId,
            prospectId: message.prospect_company_id,
            campaignId: message.campaign_id,
            email: from ?? message.to_email,
            excerpt: event.text ?? "",
          });
        }
      }

      await recordAudit(tx, {
        businessId,
        actorType: "n8n",
        action: `outreach.${event.type}`,
        targetType: "outreach_message",
        targetId: message.id,
        metadata: { classification, eventId: inserted.rows[0].id },
      });
    });
  }
  return result;
}
