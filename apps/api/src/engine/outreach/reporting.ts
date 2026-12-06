import type pg from "pg";
import { EngineError, type Queryable, withTransaction } from "../db.js";
import { recordAudit } from "../governance/audit.js";
import type { ReplyClass } from "./classify.js";
import { cancelScheduledForEmail, suppressEmail } from "./messages.js";
import { promoteToCrm } from "./promote.js";

export interface CampaignFunnel {
  recipients: number;
  scheduled: number;
  sent: number;
  failed: number;
  replied: number;
  interested: number;
  optedOut: number;
  bounced: number;
}

const FUNNEL_SQL = `
  (select count(*) from public.outreach_messages m
    where m.business_id = c.business_id and m.campaign_id = c.id and m.step = 0)::int as recipients,
  (select count(*) from public.outreach_messages m
    where m.business_id = c.business_id and m.campaign_id = c.id and m.status in ('scheduled', 'sending'))::int as scheduled,
  (select count(*) from public.outreach_messages m
    where m.business_id = c.business_id and m.campaign_id = c.id and m.status = 'sent' and not m.test_delivery)::int as sent,
  (select count(*) from public.outreach_messages m
    where m.business_id = c.business_id and m.campaign_id = c.id and m.status in ('failed', 'unconfirmed'))::int as failed,
  (select count(distinct e.prospect_company_id) from public.outreach_events e
    where e.business_id = c.business_id and e.campaign_id = c.id and e.type = 'reply'
      and coalesce(e.classification, '') not in ('auto_reply'))::int as replied,
  (select count(distinct e.prospect_company_id) from public.outreach_events e
    where e.business_id = c.business_id and e.campaign_id = c.id and e.classification = 'interested')::int as interested,
  (select count(*) from public.campaign_prospects cp
    where cp.business_id = c.business_id and cp.campaign_id = c.id and cp.stage = 'opted_out')::int as "optedOut",
  (select count(*) from public.outreach_messages m
    where m.business_id = c.business_id and m.campaign_id = c.id and m.status in ('bounced', 'complained'))::int as bounced`;

export async function listCampaigns(db: Queryable, businessId: string) {
  const { rows } = await db.query(
    `select c.id, c.name, c.summary, c.status, c.daily_send_limit, c.total_send_limit,
            c.objective_id, c.created_at, c.updated_at, ${FUNNEL_SQL}
       from public.prospect_campaigns c
      where c.business_id = $1
      order by c.created_at desc limit 100`,
    [businessId],
  );
  return rows;
}

export async function getCampaign(db: Queryable, businessId: string, campaignId: string) {
  const { rows } = await db.query(
    `select c.id, c.name, c.summary, c.status, c.daily_send_limit, c.total_send_limit,
            c.objective_id, c.approval_id, c.created_at, c.updated_at, ${FUNNEL_SQL}
       from public.prospect_campaigns c
      where c.business_id = $1 and c.id = $2`,
    [businessId, campaignId],
  );
  if (!rows[0]) return null;
  const [messages, events] = await Promise.all([
    db.query(
      `select m.id, m.step, m.to_email, m.subject, m.status, m.status_reason, m.test_delivery,
              m.scheduled_for, m.dispatched_at, m.sent_at, m.prospect_company_id,
              p.name as company, cp.stage
         from public.outreach_messages m
         join public.prospect_companies p on p.business_id = m.business_id and p.id = m.prospect_company_id
         join public.campaign_prospects cp on cp.business_id = m.business_id and cp.id = m.campaign_prospect_id
        where m.business_id = $1 and m.campaign_id = $2
        order by m.created_at`,
      [businessId, campaignId],
    ),
    db.query(
      `select e.id, e.type, e.from_email, e.subject, e.body_excerpt, e.classification,
              e.classified_by, e.handled, e.received_at, p.name as company
         from public.outreach_events e
         left join public.prospect_companies p on p.business_id = e.business_id and p.id = e.prospect_company_id
        where e.business_id = $1 and e.campaign_id = $2
        order by e.received_at desc limit 200`,
      [businessId, campaignId],
    ),
  ]);
  return { campaign: rows[0], messages: messages.rows, events: events.rows };
}

/** Pausing stops further sends at once; resuming continues within the same limits. */
export async function setCampaignPaused(
  db: Queryable,
  input: { businessId: string; campaignId: string; paused: boolean; userId: string },
): Promise<string> {
  const { rows } = await db.query<{ status: string }>(
    `update public.prospect_campaigns set status = $3
      where business_id = $1 and id = $2 and status = $4
      returning status`,
    [
      input.businessId,
      input.campaignId,
      input.paused ? "paused" : "active",
      input.paused ? "active" : "paused",
    ],
  );
  if (!rows[0]) {
    throw new EngineError(
      input.paused
        ? "Only an active campaign can be paused."
        : "Only a paused campaign can be resumed.",
      "conflict",
    );
  }
  await recordAudit(db, {
    businessId: input.businessId,
    actorType: "user",
    actorId: input.userId,
    action: input.paused ? "campaign.paused" : "campaign.resumed",
    targetType: "prospect_campaign",
    targetId: input.campaignId,
  });
  return rows[0].status;
}

export async function listReplies(db: Queryable, businessId: string, open: boolean) {
  const { rows } = await db.query(
    `select e.id, e.type, e.from_email, e.subject, e.body_excerpt, e.classification, e.classified_by,
            e.handled, e.received_at, e.campaign_id, e.prospect_company_id, e.message_id,
            p.name as company, c.name as campaign
       from public.outreach_events e
       left join public.prospect_companies p on p.business_id = e.business_id and p.id = e.prospect_company_id
       left join public.prospect_campaigns c on c.business_id = e.business_id and c.id = e.campaign_id
      where e.business_id = $1 and e.type = 'reply' and e.message_id is not null
        and ($2::boolean is false or not e.handled)
      order by e.received_at desc limit 200`,
    [businessId, open],
  );
  return rows;
}

const PERSON_CLASSES: ReplyClass[] = [
  "interested",
  "not_now",
  "wrong_person",
  "not_interested",
  "unsubscribe",
];

/**
 * A person reviews a reply: confirms or changes its class and marks it handled.
 * Changing it to unsubscribe suppresses the sender; to interested, adds a CRM lead
 * (once). Stages follow the class.
 */
export async function reviewReply(
  db: pg.Pool,
  input: {
    businessId: string;
    eventId: string;
    userId: string;
    classification?: ReplyClass;
    handled?: boolean;
  },
) {
  if (input.classification && !PERSON_CLASSES.includes(input.classification)) {
    throw new EngineError("Unknown classification.", "invalid");
  }
  return withTransaction(db, async (tx) => {
    const { rows } = await tx.query<{
      id: string;
      classification: string | null;
      from_email: string | null;
      body_excerpt: string | null;
      campaign_id: string | null;
      prospect_company_id: string | null;
      message_id: string | null;
      to_email: string | null;
      campaign_prospect_id: string | null;
    }>(
      `select e.id, e.classification, e.from_email, e.body_excerpt, e.campaign_id,
              e.prospect_company_id, e.message_id, m.to_email, m.campaign_prospect_id
         from public.outreach_events e
         left join public.outreach_messages m on m.business_id = e.business_id and m.id = e.message_id
        where e.business_id = $1 and e.id = $2 and e.type = 'reply'
        for update of e`,
      [input.businessId, input.eventId],
    );
    const event = rows[0];
    if (!event) throw new EngineError("Reply not found.", "not_found");

    const changed = input.classification && input.classification !== event.classification;
    if (changed && event.message_id && event.campaign_prospect_id) {
      const stage =
        input.classification === "unsubscribe"
          ? "opted_out"
          : input.classification === "not_interested"
            ? "lost"
            : "replied";
      await tx.query(
        `update public.campaign_prospects set stage = $3 where business_id = $1 and id = $2`,
        [input.businessId, event.campaign_prospect_id, stage],
      );
      if (input.classification === "unsubscribe") {
        for (const email of new Set(
          [event.to_email, event.from_email].filter(Boolean) as string[],
        )) {
          await suppressEmail(tx, input.businessId, email, "opt_out", "reviewed_reply");
          await cancelScheduledForEmail(tx, input.businessId, email, "opted out");
        }
      }
      if (input.classification === "interested" && event.prospect_company_id) {
        const already = await tx.query(
          `select 1 from public.audit_events
            where business_id = $1 and action = 'outreach.promoted_to_crm'
              and metadata->>'prospectId' = $2 limit 1`,
          [input.businessId, event.prospect_company_id],
        );
        if (!already.rowCount) {
          await promoteToCrm(tx, {
            businessId: input.businessId,
            prospectId: event.prospect_company_id,
            campaignId: event.campaign_id,
            email: event.from_email ?? event.to_email ?? "",
            excerpt: event.body_excerpt ?? "",
          });
        }
      }
    }
    const updated = await tx.query(
      `update public.outreach_events
          set classification = coalesce($3, classification),
              classified_by = case when $3::text is null then classified_by else 'user' end,
              handled = coalesce($4, handled)
        where business_id = $1 and id = $2
        returning id, classification, classified_by, handled`,
      [input.businessId, input.eventId, input.classification ?? null, input.handled ?? null],
    );
    await recordAudit(tx, {
      businessId: input.businessId,
      actorType: "user",
      actorId: input.userId,
      action: "outreach.reply_reviewed",
      targetType: "outreach_event",
      targetId: input.eventId,
      metadata: {
        from: event.classification,
        to: input.classification ?? null,
        handled: input.handled ?? null,
      },
    });
    return updated.rows[0];
  });
}
