import type pg from "pg";
import { type Queryable, withTransaction } from "./db.js";
import { recordAudit } from "./governance/audit.js";
import type { ApprovalRequest } from "./governance/approvals.js";

export interface PlanStep {
  step: string;
  agent: string;
  title: string;
  dependsOn: string[];
}

/**
 * Milestone 1 plan template. The orchestrator only creates and sequences tasks; it has
 * no tools of its own. Later milestones add discovery, crawling, scoring and pitching
 * steps and model-assisted planning.
 */
export const GROWTH_PLAN_V1: PlanStep[] = [
  {
    step: "research",
    agent: "market_researcher",
    title: "Identify target segments and opportunities",
    dependsOn: [],
  },
  {
    step: "match",
    agent: "solution_matcher",
    title: "Match the business's offerings to the opportunity",
    dependsOn: ["research"],
  },
  {
    step: "propose",
    agent: "outreach_manager",
    title: "Prepare a campaign proposal for approval",
    dependsOn: ["match"],
  },
];

export type ObjectiveStatus =
  "planning" | "running" | "awaiting_approval" | "completed" | "failed" | "cancelled";

export interface Objective {
  id: string;
  business_id: string;
  created_by: string | null;
  text: string;
  status: ObjectiveStatus;
  plan: PlanStep[];
  result_summary: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

const TERMINAL: ObjectiveStatus[] = ["completed", "failed", "cancelled"];

/** Creates an objective and its task graph atomically. */
export async function createObjective(
  db: pg.Pool,
  input: { businessId: string; userId: string; text: string; ip?: string | null },
  plan: PlanStep[] = GROWTH_PLAN_V1,
): Promise<{ objective: Objective; taskIds: Record<string, string> }> {
  return withTransaction(db, async (client) => {
    const { rows } = await client.query<Objective>(
      `insert into public.objectives (business_id, created_by, text, status, plan)
       values ($1, $2, $3, 'running', $4) returning *`,
      [input.businessId, input.userId, input.text.trim(), JSON.stringify(plan)],
    );
    const objective = rows[0];
    const taskIds: Record<string, string> = {};
    for (const step of plan) {
      const dependsOn = step.dependsOn.map((name) => {
        const id = taskIds[name];
        if (!id) throw new Error(`Plan step ${step.step} depends on unknown step ${name}`);
        return id;
      });
      const task = await client.query<{ id: string }>(
        `insert into public.agent_tasks
           (business_id, objective_id, agent_key, title, input, idempotency_key, depends_on)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [
          input.businessId,
          objective.id,
          step.agent,
          step.title,
          JSON.stringify({ objective: objective.text, step: step.step }),
          `${objective.id}:${step.step}`,
          dependsOn,
        ],
      );
      taskIds[step.step] = task.rows[0].id;
    }
    await recordAudit(client, {
      businessId: input.businessId,
      actorType: "user",
      actorId: input.userId,
      action: "objective.created",
      targetType: "objective",
      targetId: objective.id,
      objectiveId: objective.id,
      ip: input.ip ?? null,
      metadata: { steps: plan.map((step) => step.step) },
    });
    return { objective, taskIds };
  });
}

async function setObjectiveStatus(
  db: Queryable,
  businessId: string,
  objectiveId: string,
  status: ObjectiveStatus,
  fields: { error?: string; summary?: string } = {},
): Promise<boolean> {
  const { rowCount } = await db.query(
    `update public.objectives
        set status = $3,
            error = coalesce($4, error),
            result_summary = coalesce($5, result_summary),
            completed_at = case when $3 in ('completed', 'failed', 'cancelled') then now() else completed_at end
      where business_id = $1 and id = $2 and status <> $3 and status <> all($6)`,
    [businessId, objectiveId, status, fields.error ?? null, fields.summary ?? null, TERMINAL],
  );
  if (rowCount && rowCount > 0) {
    await recordAudit(db, {
      businessId,
      actorType: "system",
      action: `objective.${status}`,
      targetType: "objective",
      targetId: objectiveId,
      objectiveId,
      metadata: fields,
    });
    return true;
  }
  return false;
}

/** Re-derives an objective's status after one of its tasks finishes. */
export async function refreshObjectiveStatus(
  db: Queryable,
  businessId: string,
  objectiveId: string,
): Promise<void> {
  const { rows } = await db.query<{ status: string; n: string }>(
    `select status, count(*)::text as n from public.agent_tasks
      where business_id = $1 and objective_id = $2 group by status`,
    [businessId, objectiveId],
  );
  const counts = Object.fromEntries(rows.map((row) => [row.status, Number(row.n)]));
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);

  if ((counts.dead ?? 0) + (counts.failed ?? 0) > 0) {
    // Downstream steps can never run once a dependency has failed.
    await db.query(
      `update public.agent_tasks set status = 'cancelled', finished_at = now()
        where business_id = $1 and objective_id = $2 and status = 'queued'`,
      [businessId, objectiveId],
    );
    await setObjectiveStatus(db, businessId, objectiveId, "failed", {
      error: "One or more tasks failed. See the task timeline.",
    });
    return;
  }
  if (total > 0 && (counts.succeeded ?? 0) === total) {
    const pending = await db.query(
      `select 1 from public.approval_requests
        where business_id = $1 and objective_id = $2 and status = 'pending' limit 1`,
      [businessId, objectiveId],
    );
    await setObjectiveStatus(
      db,
      businessId,
      objectiveId,
      pending.rowCount ? "awaiting_approval" : "completed",
    );
  }
}

/** Applies a human approval decision to the objective it belongs to. */
export async function applyApprovalToObjective(
  db: Queryable,
  approval: ApprovalRequest,
): Promise<void> {
  if (!approval.objective_id) return;
  if (approval.status === "rejected") {
    await db.query(
      `update public.agent_tasks set status = 'cancelled', finished_at = now()
        where business_id = $1 and objective_id = $2 and status = 'queued'`,
      [approval.business_id, approval.objective_id],
    );
    await setObjectiveStatus(db, approval.business_id, approval.objective_id, "cancelled", {
      summary: "The proposal was rejected.",
    });
    return;
  }
  if (approval.status === "approved") {
    // Milestone 1 ends at approval. From Milestone 5, approval enqueues outreach tasks
    // bound to approval.payload_hash.
    const pending = await db.query(
      `select 1 from public.approval_requests
        where business_id = $1 and objective_id = $2 and status = 'pending' limit 1`,
      [approval.business_id, approval.objective_id],
    );
    if (!pending.rowCount) {
      await setObjectiveStatus(db, approval.business_id, approval.objective_id, "completed", {
        summary: "Approved.",
      });
    }
  }
}
