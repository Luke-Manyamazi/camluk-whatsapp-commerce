import type pg from "pg";
import { EngineError, type Queryable, withTransaction } from "./db.js";
import { recordAudit } from "./governance/audit.js";
import { insertPlanTasks, type Objective, type ObjectiveStatus } from "./orchestrator.js";

// Managing an objective after it has been created: retry the steps that failed, start it
// over (optionally with new wording), stop it, or delete it.
//
// Task timelines and audit events are append-only, so nothing with history is removed:
// "delete" archives the objective (hidden from the list and from duplicate checks), and
// "start over" archives the old run and creates a fresh one in the same transaction. The
// list therefore shows one entry per goal, and every run's history stays auditable.

export type ObjectiveAction = "retry" | "restart" | "cancel" | "delete";

/**
 * Which actions an objective allows. Once a campaign from it has been approved, it can't be
 * restarted or deleted: it stays attached to that campaign.
 */
export function allowedObjectiveActions(
  status: ObjectiveStatus,
  hasApprovedCampaign: boolean,
): ObjectiveAction[] {
  switch (status) {
    case "planning":
    case "running":
      return ["cancel"];
    case "awaiting_approval":
      return hasApprovedCampaign ? ["cancel"] : ["cancel", "restart", "delete"];
    case "failed":
    case "cancelled":
      return hasApprovedCampaign ? ["retry"] : ["retry", "restart", "delete"];
    case "completed":
      return hasApprovedCampaign ? [] : ["restart", "delete"];
    default:
      return [];
  }
}

/** Two objectives are duplicates when they say the same thing, ignoring case and spacing. */
export function normalizeObjectiveText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\s.!?]+$/, "")
    .trim();
}

/** An active (not archived) objective of this business with the same wording, if any. */
export async function findDuplicateObjective(
  db: Queryable,
  businessId: string,
  text: string,
  exceptId?: string,
): Promise<{ id: string; status: string } | null> {
  const { rows } = await db.query<{ id: string; status: string; text: string }>(
    `select id, status, text from public.objectives
      where business_id = $1 and archived_at is null
      order by created_at desc limit 200`,
    [businessId],
  );
  const wanted = normalizeObjectiveText(text);
  const match = rows.find(
    (row) => row.id !== exceptId && normalizeObjectiveText(row.text) === wanted,
  );
  return match ? { id: match.id, status: match.status } : null;
}

interface ActionInput {
  businessId: string;
  objectiveId: string;
  userId: string;
  ip?: string | null;
}

async function lockObjective(client: Queryable, businessId: string, objectiveId: string) {
  const { rows } = await client.query<Objective>(
    `select * from public.objectives
      where business_id = $1 and id = $2 and archived_at is null
      for update`,
    [businessId, objectiveId],
  );
  if (!rows[0]) throw new EngineError("Objective not found.", "not_found");
  const approved = await client.query(
    `select 1 from public.approval_requests
      where business_id = $1 and objective_id = $2 and status = 'approved' limit 1`,
    [businessId, objectiveId],
  );
  return { objective: rows[0], hasApprovedCampaign: Boolean(approved.rowCount) };
}

function requireAllowed(
  action: ObjectiveAction,
  objective: Objective,
  hasApprovedCampaign: boolean,
): void {
  if (allowedObjectiveActions(objective.status, hasApprovedCampaign).includes(action)) return;
  const verb = { retry: "retried", restart: "started over", cancel: "stopped", delete: "deleted" };
  const reason =
    objective.status === "running" || objective.status === "planning"
      ? "This objective is still running. Stop it first."
      : hasApprovedCampaign && (action === "restart" || action === "delete")
        ? "A campaign from this objective has been approved, so it is kept. Create a new objective instead."
        : `This objective can't be ${verb[action]} while it is ${objective.status.replace("_", " ")}.`;
  throw new EngineError(reason, "conflict");
}

async function audit(
  client: Queryable,
  input: ActionInput,
  action: string,
  metadata: Record<string, unknown>,
) {
  await recordAudit(client, {
    businessId: input.businessId,
    actorType: "user",
    actorId: input.userId,
    action,
    targetType: "objective",
    targetId: input.objectiveId,
    objectiveId: input.objectiveId,
    ip: input.ip ?? null,
    metadata,
  });
}

/** Stops whatever is still waiting: queued steps, pending drafts, unapproved campaigns. */
async function stopOutstandingWork(client: Queryable, businessId: string, objectiveId: string) {
  await client.query(
    `update public.agent_tasks set status = 'cancelled', finished_at = now(), updated_at = now()
      where business_id = $1 and objective_id = $2
        and status in ('queued', 'waiting', 'awaiting_approval')`,
    [businessId, objectiveId],
  );
  await client.query(
    `update public.approval_requests set status = 'superseded', updated_at = now()
      where business_id = $1 and objective_id = $2 and status = 'pending'`,
    [businessId, objectiveId],
  );
  await client.query(
    `update public.prospect_campaigns set status = 'cancelled', updated_at = now()
      where business_id = $1 and objective_id = $2 and status = 'proposed'`,
    [businessId, objectiveId],
  );
}

async function archive(client: Queryable, input: ActionInput, status: ObjectiveStatus) {
  await stopOutstandingWork(client, input.businessId, input.objectiveId);
  await client.query(
    `update public.objectives
        set archived_at = now(), archived_by = $3, updated_at = now(),
            status = case when $4 = 'awaiting_approval' then 'cancelled' else status end,
            completed_at = coalesce(completed_at, now())
      where business_id = $1 and id = $2`,
    [input.businessId, input.objectiveId, input.userId, status],
  );
}

/** Re-queues the steps that failed, were stopped or gave up; finished steps are kept. */
export async function retryObjective(db: pg.Pool, input: ActionInput): Promise<Objective> {
  return withTransaction(db, async (client) => {
    const { objective, hasApprovedCampaign } = await lockObjective(
      client,
      input.businessId,
      input.objectiveId,
    );
    requireAllowed("retry", objective, hasApprovedCampaign);
    const { rowCount } = await client.query(
      `update public.agent_tasks
          set status = 'queued', attempts = 0, error = null, run_after = now(),
              lease_owner = null, lease_expires_at = null, started_at = null,
              finished_at = null, updated_at = now()
        where business_id = $1 and objective_id = $2
          and status in ('failed', 'dead', 'cancelled')`,
      [input.businessId, input.objectiveId],
    );
    if (!rowCount)
      throw new EngineError(
        "There are no failed steps to retry. Start it over instead.",
        "conflict",
      );
    const { rows } = await client.query<Objective>(
      `update public.objectives
          set status = 'running', error = null, result_summary = null, completed_at = null,
              updated_at = now()
        where business_id = $1 and id = $2
        returning *`,
      [input.businessId, input.objectiveId],
    );
    await audit(client, input, "objective.retried", { steps: rowCount });
    return rows[0];
  });
}

/**
 * Runs the plan again, optionally with new wording: the old run is archived (its history
 * kept) and a fresh objective takes its place. Returns the new objective.
 */
export async function restartObjective(
  db: pg.Pool,
  input: ActionInput & { text?: string },
): Promise<Objective> {
  return withTransaction(db, async (client) => {
    const { objective, hasApprovedCampaign } = await lockObjective(
      client,
      input.businessId,
      input.objectiveId,
    );
    requireAllowed("restart", objective, hasApprovedCampaign);
    const text = input.text?.trim() || objective.text;
    const duplicate = await findDuplicateObjective(client, input.businessId, text, objective.id);
    if (duplicate)
      throw new EngineError(
        "Another objective already says this. Open that one instead.",
        "conflict",
      );

    await archive(client, input, objective.status);
    await audit(client, input, "objective.archived", { reason: "restarted" });

    const { rows } = await client.query<Objective>(
      `insert into public.objectives (business_id, created_by, text, status, plan)
       values ($1, $2, $3, 'running', $4) returning *`,
      [input.businessId, input.userId, text, JSON.stringify(objective.plan)],
    );
    const fresh = rows[0];
    // Starting over with the same wording keeps the businesses already found, so their
    // research is reused (only candidates are researched again) and they get re-scored.
    let carriedProspects = 0;
    if (text === objective.text) {
      const carried = await client.query(
        `insert into public.objective_prospects (business_id, objective_id, prospect_company_id)
         select business_id, $3, prospect_company_id from public.objective_prospects
          where business_id = $1 and objective_id = $2
         on conflict do nothing`,
        [input.businessId, objective.id, fresh.id],
      );
      carriedProspects = carried.rowCount ?? 0;
    }
    await insertPlanTasks(client, fresh, objective.plan);
    await audit(client, { ...input, objectiveId: fresh.id }, "objective.restarted", {
      previousObjectiveId: objective.id,
      edited: text !== objective.text,
      carriedProspects,
      ...(text !== objective.text ? { previousText: objective.text } : {}),
    });
    return fresh;
  });
}

/** Stops an objective: queued and waiting steps are cancelled; a step mid-run finishes. */
export async function cancelObjective(db: pg.Pool, input: ActionInput): Promise<Objective> {
  return withTransaction(db, async (client) => {
    const { objective, hasApprovedCampaign } = await lockObjective(
      client,
      input.businessId,
      input.objectiveId,
    );
    requireAllowed("cancel", objective, hasApprovedCampaign);
    await stopOutstandingWork(client, input.businessId, input.objectiveId);
    const { rows } = await client.query<Objective>(
      `update public.objectives
          set status = 'cancelled', error = 'Stopped by a user.', completed_at = now(),
              updated_at = now()
        where business_id = $1 and id = $2
        returning *`,
      [input.businessId, input.objectiveId],
    );
    await audit(client, input, "objective.cancelled", { previousStatus: objective.status });
    return rows[0];
  });
}

/**
 * "Deletes" an objective: it is archived and disappears from the list. Its history stays
 * in the audit log, and the businesses it found stay in Prospects.
 */
export async function deleteObjective(db: pg.Pool, input: ActionInput): Promise<void> {
  await withTransaction(db, async (client) => {
    const { objective, hasApprovedCampaign } = await lockObjective(
      client,
      input.businessId,
      input.objectiveId,
    );
    requireAllowed("delete", objective, hasApprovedCampaign);
    await archive(client, input, objective.status);
    await audit(client, input, "objective.deleted", {
      text: objective.text,
      status: objective.status,
    });
  });
}
