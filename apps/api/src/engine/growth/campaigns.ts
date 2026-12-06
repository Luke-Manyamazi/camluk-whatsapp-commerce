import type { Queryable } from "../db.js";
import { createApprovalRequest, type ApprovalRequest } from "../governance/approvals.js";
import { recordAudit } from "../governance/audit.js";

export interface CampaignRecipient {
  prospectId: string;
  company: string;
  contactId: string;
  email: string;
  emailType: string | null;
  service: string;
  score: number | null;
  pitchDraftId: string;
  subject: string;
  body: string;
}

export interface CampaignPayload {
  campaignId: string;
  name: string;
  channel: "email";
  dailySendLimit: number;
  totalSendLimit: number;
  recipients: CampaignRecipient[];
}

/**
 * The audience is assembled by the system, not by the model: qualified prospects of the
 * objective, each with its latest unsent pitch draft and a non-suppressed email contact.
 * Generic and role addresses (info@, sales@) are preferred over personal ones.
 */
export async function assembleAudience(
  db: Queryable,
  businessId: string,
  objectiveId: string,
): Promise<CampaignRecipient[]> {
  const { rows } = await db.query<CampaignRecipient>(
    `select distinct on (p.id)
            p.id as "prospectId", p.name as company,
            c.id as "contactId", c.email, c.email_type as "emailType",
            s.name as service,
            (select ps.score from public.prospect_scores ps
              where ps.business_id = p.business_id and ps.prospect_company_id = p.id
              order by ps.created_at desc limit 1) as score,
            d.id as "pitchDraftId", d.subject, d.body
       from public.objective_prospects op
       join public.prospect_companies p
         on p.business_id = op.business_id and p.id = op.prospect_company_id
       join public.pitch_drafts d
         on d.business_id = p.business_id and d.prospect_company_id = p.id
        and d.objective_id = op.objective_id and d.status = 'draft'
       join public.services s on s.business_id = d.business_id and s.id = d.service_id and s.active
       join public.prospect_contacts c
         on c.business_id = p.business_id and c.prospect_company_id = p.id
        and c.email is not null
        and (d.contact_id is null or d.contact_id = c.id)
      where op.business_id = $1 and op.objective_id = $2 and p.status = 'qualified'
        and c.retention_until > now()
        and not exists (
          select 1 from public.suppression_entries x
           where x.business_id = p.business_id
             and ((x.type = 'email' and x.value_normalized = lower(c.email))
               or (x.type = 'domain' and x.value_normalized = split_part(lower(c.email), '@', 2))
               or (x.type = 'domain' and x.value_normalized = p.primary_domain)))
      order by p.id,
               case c.email_type when 'generic' then 0 when 'role' then 1 else 2 end,
               d.version desc, d.created_at desc`,
    [businessId, objectiveId],
  );
  return rows.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
}

/**
 * Creates the campaign, its audience and an approval request bound to the exact
 * recipients, pitches and limits (ADR-0003). Nothing is sent.
 */
export async function proposeCampaign(
  db: Queryable,
  input: {
    businessId: string;
    objectiveId: string;
    taskId: string;
    agentKey: string;
    name: string;
    summary: string;
    dailySendLimit: number;
  },
): Promise<{ campaignId: string; approvalId: string; recipients: number } | null> {
  const recipients = await assembleAudience(db, input.businessId, input.objectiveId);
  if (recipients.length === 0) return null;

  const dailySendLimit = Math.min(input.dailySendLimit, recipients.length);
  const { rows } = await db.query<{ id: string }>(
    `insert into public.prospect_campaigns
       (business_id, objective_id, name, summary, daily_send_limit, total_send_limit, created_by_task_id)
     values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [
      input.businessId,
      input.objectiveId,
      input.name,
      input.summary,
      dailySendLimit,
      recipients.length,
      input.taskId,
    ],
  );
  const campaignId = rows[0].id;
  for (const recipient of recipients) {
    await db.query(
      `insert into public.campaign_prospects
         (business_id, campaign_id, prospect_company_id, contact_id, pitch_draft_id)
       values ($1, $2, $3, $4, $5)`,
      [
        input.businessId,
        campaignId,
        recipient.prospectId,
        recipient.contactId,
        recipient.pitchDraftId,
      ],
    );
    await db.query(
      `update public.pitch_drafts set status = 'proposed' where business_id = $1 and id = $2`,
      [input.businessId, recipient.pitchDraftId],
    );
  }

  const payload: CampaignPayload = {
    campaignId,
    name: input.name,
    channel: "email",
    dailySendLimit,
    totalSendLimit: recipients.length,
    recipients,
  };
  const approval = await createApprovalRequest(db, {
    businessId: input.businessId,
    objectiveId: input.objectiveId,
    taskId: input.taskId,
    actionType: "campaign_launch",
    riskClass: "external_write",
    requiredRole: "admin",
    summary:
      `${input.name}: email ${recipients.length} business${recipients.length === 1 ? "" : "es"}, at most ${dailySendLimit} per day. ${input.summary}`.slice(
        0,
        2000,
      ),
    payload,
    requestedByAgent: input.agentKey,
  });
  await db.query(
    `update public.prospect_campaigns set approval_id = $3 where business_id = $1 and id = $2`,
    [input.businessId, campaignId, approval.id],
  );
  return { campaignId, approvalId: approval.id, recipients: recipients.length };
}

/** Applies a human decision on a campaign_launch approval to the campaign and its drafts. */
export async function applyCampaignDecision(
  db: Queryable,
  approval: ApprovalRequest,
): Promise<void> {
  if (approval.action_type !== "campaign_launch") return;
  const payload = approval.payload as Partial<CampaignPayload>;
  if (!payload?.campaignId) return;
  const approved = approval.status === "approved";
  if (!approved && approval.status !== "rejected") return;

  await db.query(
    `update public.prospect_campaigns
        set status = $3, approved_payload_hash = case when $3 = 'approved' then $4 else null end
      where business_id = $1 and id = $2 and approval_id = $5 and status = 'proposed'`,
    [
      approval.business_id,
      payload.campaignId,
      approved ? "approved" : "cancelled",
      approval.payload_hash,
      approval.id,
    ],
  );
  await db.query(
    `update public.campaign_prospects set stage = $3
      where business_id = $1 and campaign_id = $2 and stage = 'proposed'`,
    [approval.business_id, payload.campaignId, approved ? "approved" : "excluded"],
  );
  await db.query(
    `update public.pitch_drafts set status = $3
      where business_id = $1 and status = 'proposed'
        and id in (select pitch_draft_id from public.campaign_prospects
                    where business_id = $1 and campaign_id = $2)`,
    [approval.business_id, payload.campaignId, approved ? "approved" : "rejected"],
  );
  await recordAudit(db, {
    businessId: approval.business_id,
    actorType: "system",
    action: approved ? "campaign.approved" : "campaign.cancelled",
    targetType: "prospect_campaign",
    targetId: payload.campaignId,
    objectiveId: approval.objective_id,
    approvalId: approval.id,
    metadata: { recipients: payload.recipients?.length ?? 0 },
  });
}
