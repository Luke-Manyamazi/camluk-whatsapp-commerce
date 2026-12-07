import { z } from "zod";
import { EngineError, type Queryable } from "../db.js";
import { proposeCampaign } from "../growth/campaigns.js";
import { checkPitch } from "../growth/pitch-rules.js";
import { loadGrowthProfile } from "../growth/profile.js";
import { scoreProspect } from "../growth/scoring.js";
import { payloadHash } from "../integrity.js";
import type { ExecutionContext, ToolHandler } from "./types.js";

async function ownProspect(context: ExecutionContext, prospectId: string) {
  const { rows } = await context.db.query<{
    id: string;
    status: string;
    primary_domain: string | null;
  }>(
    `select id, status, primary_domain from public.prospect_companies where business_id = $1 and id = $2`,
    [context.businessId, prospectId],
  );
  if (!rows[0]) throw new EngineError("Prospect not found for this business.", "not_found");
  return rows[0];
}

/** Every cited evidence id must be evidence recorded for this prospect. */
async function assertEvidence(context: ExecutionContext, prospectId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return;
  const { rows } = await context.db.query<{ id: string }>(
    `select id from public.prospect_evidence
      where business_id = $1 and prospect_company_id = $2 and id = any($3)`,
    [context.businessId, prospectId, unique],
  );
  const known = new Set(rows.map((row) => row.id));
  const unknown = unique.filter((id) => !known.has(id));
  if (unknown.length) {
    throw new EngineError(`Not evidence for this prospect: ${unknown.join(", ")}`, "invalid");
  }
}

async function activeService(db: Queryable, businessId: string, serviceId: string) {
  const { rows } = await db.query<{ id: string; name: string }>(
    `select id, name from public.services where business_id = $1 and id = $2 and active`,
    [businessId, serviceId],
  );
  if (!rows[0]) {
    throw new EngineError("Unknown or inactive service. Use services.list.", "invalid");
  }
  return rows[0];
}

// ---------------------------------------------------------------------------

const match = z.enum(["yes", "partial", "no", "unknown"]);
const scoreInput = z
  .object({
    prospectId: z.uuid(),
    fit: z.object({ industry: match, size: match, region: match }).strict(),
    needSignals: z
      .array(
        z
          .object({
            signal: z.string().regex(/^[a-z][a-z0-9_]{2,60}$/),
            strength: z.enum(["strong", "some"]),
            evidenceId: z.uuid(),
            note: z.string().trim().min(1).max(400),
          })
          .strict(),
      )
      .max(15),
    disqualifiedReason: z.string().trim().min(3).max(200).optional(),
  })
  .strict();

/** prospects.score — the model rates; the system scores (doc 08 §8.4). */
export const prospectsScore: ToolHandler<z.infer<typeof scoreInput>, unknown> = {
  key: "prospects.score",
  description:
    "Rate a researched prospect against the ideal customer profile: industry/size/region fit, and need signals, each citing an evidenceId. Need signal names must come from idealCustomer.needSignals in prospects.list; other names are refused. The system calculates the score and qualifies or disqualifies.",
  riskClass: "internal_write",
  input: scoreInput,
  async run(context, input) {
    const prospect = await ownProspect(context, input.prospectId);
    const profile = await loadGrowthProfile(context.db, context.businessId);
    // Unknown signal names used to be dropped silently, which scored need as 0. Refuse them
    // and say which names count, so the model can correct its call.
    const unknownSignals = input.needSignals
      .map((signal) => signal.signal)
      .filter((signal) => !profile.icp.needSignals.includes(signal));
    if (unknownSignals.length) {
      throw new EngineError(
        `Unknown need signal(s): ${[...new Set(unknownSignals)].join(", ")}. ` +
          `Use only these names: ${profile.icp.needSignals.join(", ")}. Leave out needs that none of them describe.`,
        "invalid",
      );
    }
    await assertEvidence(
      context,
      input.prospectId,
      input.needSignals.map((signal) => signal.evidenceId),
    );
    const facts = await context.db.query<{
      emails: number;
      phones_only: number;
      total: number;
      recent: number;
    }>(
      `select
         (select count(*)::int from public.prospect_contacts c
           where c.business_id = $1 and c.prospect_company_id = $2 and c.email is not null
             and not exists (select 1 from public.suppression_entries x where x.business_id = $1
               and ((x.type = 'email' and x.value_normalized = lower(c.email))
                 or (x.type = 'domain' and x.value_normalized = split_part(lower(c.email), '@', 2))))) as emails,
         (select count(*)::int from public.prospect_contacts c
           where c.business_id = $1 and c.prospect_company_id = $2 and c.email is null and c.phone is not null) as phones_only,
         (select count(*)::int from public.prospect_evidence e
           where e.business_id = $1 and e.prospect_company_id = $2) as total,
         (select count(*)::int from public.prospect_evidence e
           where e.business_id = $1 and e.prospect_company_id = $2
             and e.fetched_at > now() - interval '90 days') as recent`,
      [context.businessId, input.prospectId],
    );
    const domainSuppressed = prospect.primary_domain
      ? (
          await context.db.query(
            `select 1 from public.suppression_entries where business_id = $1 and type = 'domain' and value_normalized = $2`,
            [context.businessId, prospect.primary_domain],
          )
        ).rowCount
      : 0;
    const f = facts.rows[0];
    const result = scoreProspect(
      input,
      {
        contacts: { emails: domainSuppressed ? 0 : f.emails, phonesOnly: f.phones_only },
        evidence: { total: f.total, recent: f.recent },
      },
      profile,
    );
    const ignored = input.needSignals
      .map((signal) => signal.signal)
      .filter((signal) => !profile.icp.needSignals.includes(signal));

    await context.db.query(
      `insert into public.prospect_scores
         (business_id, prospect_company_id, objective_id, score, components, criteria, weights,
          disqualified_reason, task_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        context.businessId,
        input.prospectId,
        context.objectiveId,
        result.score,
        JSON.stringify(result.components),
        JSON.stringify({ ...input, explanation: result.explanation, ignoredSignals: ignored }),
        JSON.stringify(profile.weights),
        input.disqualifiedReason ?? null,
        context.taskId,
      ],
    );
    const status = result.disqualified
      ? "disqualified"
      : result.qualified
        ? "qualified"
        : "researched";
    await context.db.query(
      `update public.prospect_companies set status = $3
        where business_id = $1 and id = $2 and status <> 'converted'`,
      [context.businessId, input.prospectId, status],
    );
    return {
      score: result.score,
      status,
      threshold: profile.qualifyThreshold,
      components: result.components,
      explanation: result.explanation,
      ignoredSignals: ignored,
    };
  },
};

// ---------------------------------------------------------------------------

const matchInput = z
  .object({
    prospectId: z.uuid(),
    serviceId: z.uuid(),
    fitScore: z.number().int().min(0).max(100),
    rationale: z.string().trim().min(10).max(1500),
    evidenceIds: z.array(z.uuid()).min(1).max(10),
  })
  .strict();

/** prospects.match_offer — the offering must be one of the business's active services. */
export const prospectsMatchOffer: ToolHandler<z.infer<typeof matchInput>, unknown> = {
  key: "prospects.match_offer",
  description:
    "Record the single best offering (from services.list) for a qualified prospect, with a rationale tied to its evidenced needs (cite evidenceIds).",
  riskClass: "internal_write",
  input: matchInput,
  async run(context, input) {
    await ownProspect(context, input.prospectId);
    const service = await activeService(context.db, context.businessId, input.serviceId);
    await assertEvidence(context, input.prospectId, input.evidenceIds);
    await context.db.query(
      `insert into public.prospect_offer_matches
         (business_id, prospect_company_id, objective_id, service_id, fit_score, rationale, evidence_ids, task_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        context.businessId,
        input.prospectId,
        context.objectiveId,
        input.serviceId,
        input.fitScore,
        input.rationale,
        input.evidenceIds,
        context.taskId,
      ],
    );
    return { matched: true, service: service.name };
  },
};

// ---------------------------------------------------------------------------

const pitchInput = z
  .object({
    prospectId: z.uuid(),
    serviceId: z.uuid(),
    contactId: z.uuid().optional(),
    subject: z.string().trim().min(3).max(150),
    body: z.string().trim().min(50).max(3000),
    evidenceIds: z.array(z.uuid()).min(1).max(10),
  })
  .strict();

/**
 * pitches.draft — stores a first-contact email for a qualified prospect. Drafts must cite
 * evidence and pass the pitch rules (no placeholders, prices, links or pressure). Earlier
 * unsent drafts for the same prospect and objective are superseded.
 */
export const pitchesDraft: ToolHandler<z.infer<typeof pitchInput>, unknown> = {
  key: "pitches.draft",
  description:
    "Store a short, specific first-contact email for a QUALIFIED prospect: lead with its evidenced problem and one offering, cite evidenceIds. No prices, links, placeholders or opt-out text (the system adds sender details and opt-out). Nothing is sent.",
  riskClass: "internal_write",
  input: pitchInput,
  async run(context, input) {
    const prospect = await ownProspect(context, input.prospectId);
    if (prospect.status !== "qualified") {
      throw new EngineError("Only qualified prospects get pitches.", "invalid");
    }
    await activeService(context.db, context.businessId, input.serviceId);
    await assertEvidence(context, input.prospectId, input.evidenceIds);
    if (input.contactId) {
      const contact = await context.db.query(
        `select 1 from public.prospect_contacts
          where business_id = $1 and prospect_company_id = $2 and id = $3 and email is not null`,
        [context.businessId, input.prospectId, input.contactId],
      );
      if (!contact.rowCount)
        throw new EngineError(
          "contactId must be one of this prospect's contacts that has an email address (pitches are sent by email). Leave contactId out to use the prospect's best email.",
          "invalid",
        );
    }
    const problems = checkPitch(input.subject, input.body);
    if (problems.length) {
      return { saved: false, problems };
    }
    const version = await context.db.query<{ next: number }>(
      `select coalesce(max(version), 0) + 1 as next from public.pitch_drafts
        where business_id = $1 and prospect_company_id = $2`,
      [context.businessId, input.prospectId],
    );
    await context.db.query(
      `update public.pitch_drafts set status = 'superseded'
        where business_id = $1 and prospect_company_id = $2 and objective_id = $3 and status = 'draft'`,
      [context.businessId, input.prospectId, context.objectiveId],
    );
    const { rows } = await context.db.query<{ id: string }>(
      `insert into public.pitch_drafts
         (business_id, prospect_company_id, objective_id, contact_id, service_id, version,
          subject, body, evidence_ids, content_hash, task_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
      [
        context.businessId,
        input.prospectId,
        context.objectiveId,
        input.contactId ?? null,
        input.serviceId,
        version.rows[0].next,
        input.subject,
        input.body,
        input.evidenceIds,
        payloadHash({ subject: input.subject, body: input.body }),
        context.taskId,
      ],
    );
    return { saved: true, pitchDraftId: rows[0].id, version: version.rows[0].next };
  },
};

// ---------------------------------------------------------------------------

const campaignInput = z
  .object({
    name: z.string().trim().min(3).max(150),
    // Long summaries are shortened rather than refused: a refusal at the end of a run can
    // leave no budget to try again.
    summary: z.string().trim().min(10).max(6000),
    dailySendLimit: z.number().int().min(1).max(50).optional(),
  })
  .strict();

/**
 * campaign.propose — the system assembles the audience (qualified prospects with a
 * pitch and a reachable, non-suppressed email) and asks a person to approve exactly that.
 */
export const campaignPropose: ToolHandler<z.infer<typeof campaignInput>, unknown> = {
  key: "campaign.propose",
  description:
    "Propose this objective's email campaign for human approval. The system builds the audience from qualified prospects that have a pitch and a reachable, non-suppressed email. Provide a name, a short summary and an optional daily send limit (default 20). Nothing is sent.",
  riskClass: "internal_write",
  input: campaignInput,
  async run(context, input) {
    const proposed = await proposeCampaign(context.db, {
      businessId: context.businessId,
      objectiveId: context.objectiveId,
      taskId: context.taskId,
      agentKey: context.agentKey,
      name: input.name,
      summary: input.summary.length > 1500 ? `${input.summary.slice(0, 1499)}…` : input.summary,
      dailySendLimit: input.dailySendLimit ?? 20,
    });
    if (!proposed) {
      return {
        proposed: false,
        reason:
          "No qualified prospect has both a pitch and a reachable, non-suppressed email address. Nothing to approve.",
      };
    }
    return { proposed: true, ...proposed, status: "pending_approval" };
  },
};
