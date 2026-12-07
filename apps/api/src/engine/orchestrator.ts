import type pg from "pg";
import { describeOutcome, objectiveFunnel } from "./growth/outcome.js";
import { type Queryable, withTransaction } from "./db.js";
import { recordAudit, recordTaskEvent } from "./governance/audit.js";
import type { ApprovalRequest } from "./governance/approvals.js";
import { applyCampaignDecision, proposeCampaign } from "./growth/campaigns.js";
import { createMessagesForApprovedCampaign } from "./outreach/messages.js";

export interface PlanStep {
  step: string;
  agent: string;
  title: string;
  dependsOn: string[];
  /**
   * After this step succeeds, create one task per prospect it found (up to `max`), and
   * make the `blocks` steps wait for all of them.
   */
  fanOut?: { agent: string; titlePrefix: string; blocks: string[]; max: number };
}

/**
 * Milestone 1 plan template. The orchestrator only creates and sequences tasks; it has
 * no tools of its own. Later milestones add discovery, crawling, scoring and pitching
 * steps and model-assisted planning.
 */
export const GROWTH_PLAN: PlanStep[] = [
  {
    step: "research",
    agent: "market_researcher",
    title: "Identify target segments and find candidate businesses",
    dependsOn: [],
    fanOut: {
      agent: "web_researcher",
      titlePrefix: "Research",
      blocks: ["qualify"],
      max: Number(process.env.ENGINE_MAX_PROSPECTS_PER_OBJECTIVE ?? 10),
    },
  },
  {
    step: "qualify",
    agent: "qualifier",
    title: "Score prospects against the ideal customer profile",
    dependsOn: ["research"],
  },
  {
    step: "match",
    agent: "solution_matcher",
    title: "Match each qualified prospect to the best offering",
    dependsOn: ["qualify"],
  },
  {
    step: "pitch",
    agent: "copywriter",
    title: "Write personalised pitches for qualified prospects",
    dependsOn: ["match"],
  },
  {
    step: "propose",
    agent: "outreach_manager",
    title: "Prepare the campaign proposal for approval",
    dependsOn: ["pitch"],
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

/**
 * Inserts one task per plan step for an objective, wiring dependencies by step name.
 * Used when an objective is created and when it is started over.
 */
export async function insertPlanTasks(
  db: Queryable,
  objective: Pick<Objective, "id" | "business_id" | "text">,
  plan: PlanStep[],
): Promise<Record<string, string>> {
  const taskIds: Record<string, string> = {};
  for (const step of plan) {
    const dependsOn = step.dependsOn.map((name) => {
      const id = taskIds[name];
      if (!id) throw new Error(`Plan step ${step.step} depends on unknown step ${name}`);
      return id;
    });
    const task = await db.query<{ id: string }>(
      `insert into public.agent_tasks
         (business_id, objective_id, agent_key, title, input, idempotency_key, depends_on)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [
        objective.business_id,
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
  return taskIds;
}

/** Creates an objective and its task graph atomically. */
export async function createObjective(
  db: pg.Pool,
  input: { businessId: string; userId: string; text: string; ip?: string | null },
  plan: PlanStep[] = GROWTH_PLAN,
): Promise<{ objective: Objective; taskIds: Record<string, string> }> {
  return withTransaction(db, async (client) => {
    const { rows } = await client.query<Objective>(
      `insert into public.objectives (business_id, created_by, text, status, plan)
       values ($1, $2, $3, 'running', $4) returning *`,
      [input.businessId, input.userId, input.text.trim(), JSON.stringify(plan)],
    );
    const objective = rows[0];
    const taskIds = await insertPlanTasks(client, objective, plan);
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
  // Per-prospect research tasks (fan-out tasks, which have a parent) are best effort: if one
  // fails, the objective carries on with the research that succeeded.
  const { rows } = await db.query<{ status: string; optional: boolean; n: string }>(
    `select status, parent_task_id is not null as optional, count(*)::text as n
       from public.agent_tasks
      where business_id = $1 and objective_id = $2
      group by status, parent_task_id is not null`,
    [businessId, objectiveId],
  );
  const counts: Record<string, number> = {};
  let blockingFailures = 0;
  for (const row of rows) {
    const n = Number(row.n);
    const failedRow = row.status === "failed" || row.status === "dead";
    if (failedRow && row.optional) {
      counts.succeeded = (counts.succeeded ?? 0) + n; // finished, for status purposes
      continue;
    }
    if (failedRow) blockingFailures += n;
    counts[row.status] = (counts[row.status] ?? 0) + n;
  }
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);

  if (blockingFailures > 0) {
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
    let proposed = Boolean(pending.rowCount);
    if (!proposed) proposed = await proposeIfAgentDidNot(db, businessId, objectiveId);
    const summary = describeOutcome(await objectiveFunnel(db, businessId, objectiveId), proposed);
    await setObjectiveStatus(
      db,
      businessId,
      objectiveId,
      proposed ? "awaiting_approval" : "completed",
      { summary },
    );
  }
}

/**
 * Safety net: when every step has finished, there are pitches ready and nothing has been
 * proposed for this objective yet (for example the Outreach Manager's call was rejected
 * for its length and it ran out of budget), the system proposes the campaign itself. It
 * still only waits for a person's approval: nothing is sent.
 */
async function proposeIfAgentDidNot(
  db: Queryable,
  businessId: string,
  objectiveId: string,
): Promise<boolean> {
  const earlier = await db.query(
    `select 1 from public.approval_requests
      where business_id = $1 and objective_id = $2 and action_type = 'campaign_launch' limit 1`,
    [businessId, objectiveId],
  );
  if (earlier.rowCount) return false;
  const { rows } = await db.query<{ id: string; text: string; task_id: string | null }>(
    `select o.id, o.text,
            (select t.id from public.agent_tasks t
              where t.business_id = o.business_id and t.objective_id = o.id
              order by (t.agent_key = 'outreach_manager') desc, t.finished_at desc nulls last
              limit 1) as task_id
       from public.objectives o where o.business_id = $1 and o.id = $2`,
    [businessId, objectiveId],
  );
  const objective = rows[0];
  if (!objective?.task_id) return false;
  const proposed = await proposeCampaign(db, {
    businessId,
    objectiveId,
    taskId: objective.task_id,
    agentKey: "outreach_manager",
    name: `Outreach: ${objective.text}`.slice(0, 150),
    summary:
      "Proposed by the system because the Outreach Manager did not submit it. Review each pitch and recipient before approving.",
    dailySendLimit: 5,
  });
  if (proposed) {
    await recordAudit(db, {
      businessId,
      actorType: "system",
      action: "campaign.proposed_by_system",
      targetType: "prospect_campaign",
      targetId: proposed.campaignId,
      objectiveId,
      approvalId: proposed.approvalId,
      metadata: { recipients: proposed.recipients },
    });
  }
  return Boolean(proposed);
}

/** Applies a human approval decision to the objective it belongs to. */
export async function applyApprovalToObjective(
  db: Queryable,
  approval: ApprovalRequest,
): Promise<void> {
  await applyCampaignDecision(db, approval);
  const scheduled = await createMessagesForApprovedCampaign(db, approval);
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
    // Approval schedules the messages (bound to the approved content); the outreach
    // sender delivers them within the business's sending window and limits.
    const pending = await db.query(
      `select 1 from public.approval_requests
        where business_id = $1 and objective_id = $2 and status = 'pending' limit 1`,
      [approval.business_id, approval.objective_id],
    );
    if (!pending.rowCount) {
      const current = await db.query<{ result_summary: string | null }>(
        "select result_summary from public.objectives where business_id = $1 and id = $2",
        [approval.business_id, approval.objective_id],
      );
      const outcome =
        scheduled > 0
          ? `Approved: ${scheduled} email${scheduled === 1 ? "" : "s"} scheduled. They are sent within the sending window once outreach is switched on in Engine settings.`
          : "Approved.";
      await setObjectiveStatus(db, approval.business_id, approval.objective_id, "completed", {
        summary: [
          current.rows[0]?.result_summary?.replace(
            / A campaign is waiting for your approval\.$/,
            "",
          ),
          outcome,
        ]
          .filter(Boolean)
          .join(" "),
      });
    }
  }
}

interface SucceededTask {
  id: string;
  business_id: string;
  objective_id: string;
  input: { step?: string };
}

/**
 * Runs in the same transaction that marks a task succeeded, so steps that must wait for
 * fan-out tasks can never be claimed before those tasks exist.
 */
export async function onTaskSucceeded(db: Queryable, task: SucceededTask): Promise<number> {
  const { rows } = await db.query<{ plan: PlanStep[]; text: string }>(
    "select plan, text from public.objectives where business_id = $1 and id = $2",
    [task.business_id, task.objective_id],
  );
  const step = rows[0]?.plan.find((candidate) => candidate.step === task.input.step);
  if (!step?.fanOut) return 0;
  const { fanOut } = step;

  const prospects = await db.query<{ id: string; name: string; website_url: string }>(
    `select p.id, p.name, p.website_url
       from public.objective_prospects op
       join public.prospect_companies p
         on p.business_id = op.business_id and p.id = op.prospect_company_id
      where op.business_id = $1 and op.objective_id = $2
        and p.website_url is not null and p.status = 'candidate'
      order by op.created_at
      limit $3`,
    [task.business_id, task.objective_id, Math.max(0, fanOut.max)],
  );

  const created: string[] = [];
  for (const prospect of prospects.rows) {
    const inserted = await db.query<{ id: string }>(
      `insert into public.agent_tasks
         (business_id, objective_id, parent_task_id, agent_key, title, input, idempotency_key, depends_on)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (business_id, idempotency_key) do nothing
       returning id`,
      [
        task.business_id,
        task.objective_id,
        task.id,
        fanOut.agent,
        `${fanOut.titlePrefix} ${prospect.name}`.slice(0, 200),
        JSON.stringify({
          objective: rows[0].text,
          step: "investigate",
          prospectId: prospect.id,
          prospectName: prospect.name,
          website: prospect.website_url,
        }),
        `${task.objective_id}:investigate:${prospect.id}`,
        [task.id],
      ],
    );
    if (inserted.rows[0]) created.push(inserted.rows[0].id);
  }

  if (created.length) {
    await db.query(
      `update public.agent_tasks
          set depends_on = depends_on || $3::uuid[]
        where business_id = $1 and objective_id = $2 and status = 'queued'
          and input->>'step' = any($4)`,
      [task.business_id, task.objective_id, created, fanOut.blocks],
    );
  }
  await recordTaskEvent(db, task.business_id, task.id, "delegation", {
    agent: fanOut.agent,
    tasksCreated: created.length,
    prospectsConsidered: prospects.rowCount,
  });
  return created.length;
}
