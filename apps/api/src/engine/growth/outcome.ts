import type { Queryable } from "../db.js";

export interface ObjectiveFunnel {
  searches: number;
  searchErrors: string[];
  candidatesFound: number;
  saved: number;
  researched: number;
  qualified: number;
  matched: number;
  withEmail: number;
  pitched: number;
}

/** Counts how far an objective's prospects got through the growth pipeline. */
export async function objectiveFunnel(
  db: Queryable,
  businessId: string,
  objectiveId: string,
): Promise<ObjectiveFunnel> {
  const { rows } = await db.query<{
    searches: string;
    search_errors: string[] | null;
    candidates_found: string;
    saved: string;
    researched: string;
    qualified: string;
    matched: string;
    with_email: string;
    pitched: string;
  }>(
    `with tasks as (
       select id from public.agent_tasks where business_id = $1 and objective_id = $2
     ), search_events as (
       select e.type, e.payload from public.agent_task_events e
        where e.business_id = $1 and e.task_id in (select id from tasks)
          and e.payload->>'tool' = 'discovery.search' and e.type in ('tool_result', 'error')
     ), prospects as (
       select p.id, p.status from public.objective_prospects op
         join public.prospect_companies p
           on p.business_id = op.business_id and p.id = op.prospect_company_id
        where op.business_id = $1 and op.objective_id = $2
     )
     select
       (select count(*) from search_events)::text as searches,
       (select array_agg(payload->>'message') from search_events where type = 'error') as search_errors,
       (select coalesce(sum(jsonb_array_length(coalesce(payload->'output'->'candidates', '[]'::jsonb))), 0)
          from search_events where type = 'tool_result')::text as candidates_found,
       (select count(*) from prospects)::text as saved,
       (select count(distinct ev.prospect_company_id) from public.prospect_evidence ev
         where ev.business_id = $1 and ev.prospect_company_id in (select id from prospects))::text as researched,
       (select count(*) from prospects where status in ('qualified', 'converted'))::text as qualified,
       (select count(distinct m.prospect_company_id) from public.prospect_offer_matches m
         where m.business_id = $1 and m.prospect_company_id in (select id from prospects))::text as matched,
       (select count(distinct c.prospect_company_id) from public.prospect_contacts c
         where c.business_id = $1 and c.email is not null
           and c.prospect_company_id in (select id from prospects))::text as with_email,
       (select count(distinct d.prospect_company_id) from public.pitch_drafts d
         where d.business_id = $1 and d.objective_id = $2)::text as pitched`,
    [businessId, objectiveId],
  );
  const row = rows[0];
  return {
    searches: Number(row.searches),
    searchErrors: (row.search_errors ?? []).filter(Boolean).slice(0, 3),
    candidatesFound: Number(row.candidates_found),
    saved: Number(row.saved),
    researched: Number(row.researched),
    qualified: Number(row.qualified),
    matched: Number(row.matched),
    withEmail: Number(row.with_email),
    pitched: Number(row.pitched),
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A plain-language account of what an objective produced and, if nothing, why. */
export function describeOutcome(funnel: ObjectiveFunnel, proposed: boolean): string {
  const counts =
    `Found ${plural(funnel.saved, "business", "businesses")}, researched ${funnel.researched}, ` +
    `qualified ${funnel.qualified}, matched ${funnel.matched}, pitched ${funnel.pitched}.`;
  if (proposed) return `${counts} A campaign is waiting for your approval.`;

  let reason: string;
  if (funnel.searchErrors.length > 0 && funnel.saved === 0) {
    reason = `The business search failed: ${funnel.searchErrors[0]}`;
  } else if (funnel.searches === 0 && funnel.saved === 0) {
    reason = "No business search was run.";
  } else if (funnel.candidatesFound === 0 && funnel.saved === 0) {
    reason =
      "The business search returned no businesses. Try naming a business type and a city, e.g. 'logistics companies in Johannesburg'.";
  } else if (funnel.saved === 0) {
    reason = "Businesses were found but none were saved as prospects.";
  } else if (funnel.researched === 0) {
    reason =
      "None of the businesses had a website the engine could read, so there was no evidence to qualify them on.";
  } else if (funnel.qualified === 0) {
    reason = "None of the researched businesses met the qualification threshold.";
  } else if (funnel.matched === 0) {
    reason = "No qualified business was matched to one of your services.";
  } else if (funnel.withEmail === 0) {
    reason =
      "No qualified business publishes an email address on its website, so there is no one to send a pitch to.";
  } else if (funnel.pitched === 0) {
    reason = "No pitch passed the writing rules.";
  } else {
    reason = "Every pitched business was suppressed or unreachable.";
  }
  return `${counts} No campaign to approve. ${reason}`;
}
