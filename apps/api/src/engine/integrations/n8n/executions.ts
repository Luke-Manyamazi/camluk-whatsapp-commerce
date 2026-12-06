import type pg from "pg";
import { EngineError, type Queryable, withTransaction } from "../../db.js";
import { recordAudit } from "../../governance/audit.js";
import { payloadHash, redact } from "../../integrity.js";
import type { N8nClient } from "./client.js";

/**
 * Durable tracking of n8n runs (doc 05 §5.6). Postgres is the source of truth: a run is
 * recorded before n8n is called, triggered by the dispatcher, and finished only by a
 * verified callback or by the timeout sweeper.
 *
 *   pending ──dispatch──▶ triggered ──callback──▶ succeeded | failed
 *      ▲                     │
 *      └──retry (backoff)────┴──deadline──▶ timed_out (or retried if safe)
 */

export type ExecutionStatus =
  "pending" | "triggered" | "succeeded" | "failed" | "timed_out" | "cancelled";

export const TERMINAL_STATUSES: ExecutionStatus[] = [
  "succeeded",
  "failed",
  "timed_out",
  "cancelled",
];

export interface WorkflowExecution {
  id: string;
  business_id: string;
  workflow_key: string;
  task_id: string | null;
  subject_type: string | null;
  subject_id: string | null;
  status: ExecutionStatus;
  attempt: number;
  max_attempts: number;
  input: Record<string, unknown>;
  response: Record<string, unknown> | null;
  error: string | null;
  n8n_execution_id: string | null;
  created_at: Date;
  finished_at: Date | null;
}

/** Runs when an execution reaches a terminal state, in the same transaction. */
export type ExecutionHook = (db: Queryable, execution: WorkflowExecution) => Promise<void>;
const hooks = new Map<string, ExecutionHook>();

export function onExecutionFinished(workflowKey: string, hook: ExecutionHook): void {
  hooks.set(workflowKey, hook);
}

async function finish(
  db: Queryable,
  execution: WorkflowExecution,
  actorType: "n8n" | "system",
): Promise<void> {
  await recordAudit(db, {
    businessId: execution.business_id,
    actorType,
    action: `workflow.${execution.status}`,
    targetType: "workflow_execution",
    targetId: execution.id,
    taskId: execution.task_id,
    metadata: {
      workflow: execution.workflow_key,
      attempt: execution.attempt,
      ...(execution.error ? { error: execution.error } : {}),
    },
  });
  const hook = hooks.get(execution.workflow_key);
  if (hook) await hook(db, execution);
}

/** Records a run for the dispatcher. Nothing is sent to n8n here. */
export async function startWorkflow(
  db: Queryable,
  input: {
    businessId: string;
    workflowKey: string;
    input: Record<string, unknown>;
    taskId?: string | null;
    subjectType?: string;
    subjectId?: string;
    createdBy?: string | null;
  },
): Promise<WorkflowExecution> {
  const definition = await db.query<{ max_attempts: number; enabled: boolean }>(
    "select max_attempts, enabled from public.workflow_definitions where key = $1",
    [input.workflowKey],
  );
  if (!definition.rows[0])
    throw new EngineError(`Unknown workflow ${input.workflowKey}`, "invalid");
  if (!definition.rows[0].enabled) {
    throw new EngineError(`Workflow ${input.workflowKey} is disabled`, "forbidden");
  }
  const { rows } = await db.query<WorkflowExecution>(
    `insert into public.workflow_executions
       (business_id, workflow_key, task_id, subject_type, subject_id, max_attempts,
        input, request_payload_hash, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     returning *`,
    [
      input.businessId,
      input.workflowKey,
      input.taskId ?? null,
      input.subjectType ?? null,
      input.subjectId ?? null,
      definition.rows[0].max_attempts,
      input.input,
      payloadHash(input.input),
      input.createdBy ?? null,
    ],
  );
  return rows[0];
}

function backoffSeconds(attempt: number): number {
  const base = Math.min(30 * 2 ** Math.max(attempt - 1, 0), 1800);
  return Math.round(base * (0.8 + Math.random() * 0.4));
}

/** Triggers due pending runs. Safe with several workers (SKIP LOCKED). */
export async function dispatchDueExecutions(
  db: pg.Pool,
  client: N8nClient,
  limit = 10,
): Promise<number> {
  const claimed = await withTransaction(db, async (tx) => {
    const { rows } = await tx.query<WorkflowExecution & { n8n_path: string }>(
      `with due as (
         select e.id from public.workflow_executions e
          where e.status = 'pending' and e.next_attempt_at <= now()
          order by e.next_attempt_at
          limit $1
          for update skip locked
       )
       update public.workflow_executions e
          set status = 'triggered', attempt = e.attempt + 1, triggered_at = now(),
              deadline_at = now() + make_interval(secs => d.timeout_seconds), error = null
         from due, public.workflow_definitions d
        where e.id = due.id and d.key = e.workflow_key
       returning e.*, d.n8n_path`,
      [limit],
    );
    return rows;
  });

  for (const execution of claimed) {
    const result = await client.trigger(execution.n8n_path, {
      executionId: execution.id,
      businessId: execution.business_id,
      workflowKey: execution.workflow_key,
      attempt: execution.attempt,
      callbackUrl: client.config.callbackUrl,
      input: execution.input,
    });
    if (result.accepted) {
      await db.query(
        `update public.workflow_executions set n8n_execution_id = coalesce($2, n8n_execution_id)
          where id = $1 and status = 'triggered'`,
        [execution.id, result.n8nExecutionId],
      );
      continue;
    }
    await withTransaction(db, async (tx) => {
      const retry = result.retryable && execution.attempt < execution.max_attempts;
      const { rows } = await tx.query<WorkflowExecution>(
        `update public.workflow_executions
            set status = $2, error = $3,
                next_attempt_at = now() + make_interval(secs => $4),
                finished_at = case when $2 = 'failed' then now() else null end
          where id = $1 and status = 'triggered'
          returning *`,
        [
          execution.id,
          retry ? "pending" : "failed",
          result.error,
          backoffSeconds(execution.attempt),
        ],
      );
      if (rows[0]?.status === "failed") await finish(tx, rows[0], "system");
    });
  }
  return claimed.length;
}

/** Runs past their deadline: retried when that is safe, otherwise timed out. */
export async function sweepTimedOutExecutions(db: pg.Pool, limit = 50): Promise<number> {
  return withTransaction(db, async (tx) => {
    const { rows } = await tx.query<WorkflowExecution & { retry_on_timeout: boolean }>(
      `select e.*, d.retry_on_timeout from public.workflow_executions e
         join public.workflow_definitions d on d.key = e.workflow_key
        where e.status = 'triggered' and e.deadline_at < now()
        order by e.deadline_at
        limit $1
        for update of e skip locked`,
      [limit],
    );
    for (const execution of rows) {
      const retry = execution.retry_on_timeout && execution.attempt < execution.max_attempts;
      const updated = await tx.query<WorkflowExecution>(
        `update public.workflow_executions
            set status = $2, error = $3,
                next_attempt_at = now() + make_interval(secs => $4),
                finished_at = case when $2 = 'timed_out' then now() else null end
          where id = $1 returning *`,
        [
          execution.id,
          retry ? "pending" : "timed_out",
          "No callback from n8n before the deadline.",
          backoffSeconds(execution.attempt),
        ],
      );
      if (!retry) await finish(tx, updated.rows[0], "system");
    }
    return rows.length;
  });
}

export interface CallbackInput {
  executionId: string;
  businessId: string;
  status: "succeeded" | "failed";
  output?: Record<string, unknown>;
  error?: string;
  n8nExecutionId?: string;
}

export type CallbackOutcome =
  | { code: 200; result: "recorded" | "ignored_terminal" }
  | { code: 404; result: "unknown_execution" }
  | { code: 409; result: "business_mismatch" };

/**
 * Applies a verified callback. The stored business_id is authoritative; a callback for
 * a run that already finished is acknowledged and ignored (replay protection).
 */
export async function applyCallback(db: pg.Pool, input: CallbackInput): Promise<CallbackOutcome> {
  return withTransaction(db, async (tx) => {
    const { rows } = await tx.query<WorkflowExecution>(
      "select * from public.workflow_executions where id = $1 for update",
      [input.executionId],
    );
    const execution = rows[0];
    if (!execution) return { code: 404, result: "unknown_execution" };
    if (execution.business_id !== input.businessId) {
      await recordAudit(tx, {
        businessId: execution.business_id,
        actorType: "n8n",
        action: "workflow.callback_rejected",
        targetType: "workflow_execution",
        targetId: execution.id,
        metadata: { reason: "business_mismatch" },
      });
      return { code: 409, result: "business_mismatch" };
    }
    if (TERMINAL_STATUSES.includes(execution.status)) {
      return { code: 200, result: "ignored_terminal" };
    }
    const updated = await tx.query<WorkflowExecution>(
      `update public.workflow_executions
          set status = $2, response = $3, error = $4,
              n8n_execution_id = coalesce($5, n8n_execution_id),
              callback_received_at = now(), finished_at = now()
        where id = $1 returning *`,
      [
        execution.id,
        input.status,
        redact(input.output ?? {}),
        input.status === "failed"
          ? (input.error ?? "n8n reported a failure.").slice(0, 2000)
          : null,
        input.n8nExecutionId?.slice(0, 100) ?? null,
      ],
    );
    await finish(tx, updated.rows[0], "n8n");
    return { code: 200, result: "recorded" };
  });
}
