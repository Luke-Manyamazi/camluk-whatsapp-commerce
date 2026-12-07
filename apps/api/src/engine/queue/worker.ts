import crypto from "node:crypto";
import type pg from "pg";
import { loadEffectiveAgent } from "../agents/registry.js";
import { EngineError, withTransaction } from "../db.js";
import { createApprovalRequest } from "../governance/approvals.js";
import { recordTaskEvent } from "../governance/audit.js";
import type { ModelProvider } from "../models/types.js";
import { onTaskSucceeded, refreshObjectiveStatus } from "../orchestrator.js";
import { runAgent } from "../runtime/agent-runtime.js";
import type { ToolRegistry } from "../tools/types.js";

export interface ClaimedTask {
  id: string;
  business_id: string;
  objective_id: string;
  agent_key: string;
  title: string;
  input: { objective?: string; step?: string } & Record<string, unknown>;
  depends_on: string[];
  attempts: number;
  max_attempts: number;
}

export interface WorkerOptions {
  db: pg.Pool;
  provider: ModelProvider;
  registry: ToolRegistry;
  workerId?: string;
  leaseSeconds?: number;
  batchSize?: number;
  /** Housekeeping run on every tick before tasks are claimed (e.g. n8n dispatch). */
  periodic?: Array<{ name: string; run: () => Promise<unknown> }>;
  log?: (message: string, details?: Record<string, unknown>) => void;
}

/**
 * Claims and executes agent tasks from the Postgres queue (ADR-0002). Safe to run as
 * several processes: claims use SKIP LOCKED, completions require the lease, and expired
 * leases are recovered with backoff.
 */
export class EngineWorker {
  readonly workerId: string;
  private readonly leaseSeconds: number;
  private readonly batchSize: number;
  private timer: NodeJS.Timeout | null = null;
  /** Last logged error per periodic job, so a persistent failure logs every 10 minutes, not every tick. */
  private readonly periodicErrors = new Map<string, { message: string; at: number }>();
  private running = false;

  constructor(private readonly options: WorkerOptions) {
    this.workerId = options.workerId ?? `worker-${crypto.randomUUID().slice(0, 8)}`;
    this.leaseSeconds = options.leaseSeconds ?? 120;
    this.batchSize = options.batchSize ?? 4;
  }

  private log(message: string, details: Record<string, unknown> = {}) {
    (this.options.log ?? ((m, d) => console.log(JSON.stringify({ level: "info", msg: m, ...d }))))(
      message,
      { workerId: this.workerId, ...details },
    );
  }

  /** One poll: recover expired leases, claim a batch, run it. Returns tasks processed. */
  async tick(): Promise<number> {
    const { db } = this.options;
    for (const job of this.options.periodic ?? []) {
      try {
        await job.run();
        this.periodicErrors.delete(job.name);
      } catch (error) {
        const message = (error as Error).message;
        const last = this.periodicErrors.get(job.name);
        if (!last || last.message !== message || Date.now() - last.at > 600_000) {
          this.periodicErrors.set(job.name, { message, at: Date.now() });
          this.log("periodic job failed", { job: job.name, error: message });
        }
      }
    }
    await db.query("select public.recover_expired_agent_tasks()");
    const { rows } = await db.query<ClaimedTask>(
      "select * from public.claim_agent_tasks($1, $2, $3)",
      [this.workerId, this.batchSize, this.leaseSeconds],
    );
    for (const task of rows) await this.execute(task);
    return rows.length;
  }

  /** Runs until no task is ready. Used by tests and the inline development mode. */
  async runUntilIdle(maxTicks = 100): Promise<number> {
    let total = 0;
    for (let i = 0; i < maxTicks; i += 1) {
      const processed = await this.tick();
      total += processed;
      if (processed === 0) return total;
    }
    return total;
  }

  start(pollMs = 2000): void {
    if (this.timer) return;
    const loop = async () => {
      if (this.running) return;
      this.running = true;
      try {
        await this.tick();
      } catch (error) {
        this.log("worker tick failed", { error: (error as Error).message });
      } finally {
        this.running = false;
      }
    };
    this.timer = setInterval(() => void loop(), pollMs);
    void loop();
    this.log("worker started", { pollMs });
  }

  /** Stops polling and waits for the current batch to finish (graceful shutdown). */
  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    while (this.running) await new Promise((resolve) => setTimeout(resolve, 100));
    this.log("worker stopped");
  }

  private async execute(task: ClaimedTask): Promise<void> {
    const { db, provider, registry } = this.options;
    const event = (type: Parameters<typeof recordTaskEvent>[3], payload: Record<string, unknown>) =>
      recordTaskEvent(db, task.business_id, task.id, type, payload);

    await event("status_change", {
      status: "running",
      attempt: task.attempts,
      worker: this.workerId,
    });
    const heartbeat = setInterval(
      () =>
        void db
          .query("select public.heartbeat_agent_task($1, $2, $3)", [
            task.id,
            this.workerId,
            this.leaseSeconds,
          ])
          .catch(() => undefined),
      Math.max(1000, (this.leaseSeconds * 1000) / 3),
    );

    try {
      const agent = await loadEffectiveAgent(db, task.business_id, task.agent_key);
      if (!agent.enabled) {
        throw new EngineError(`Agent ${agent.key} is disabled for this business.`, "forbidden");
      }
      const brief = await this.buildBrief(task);
      const result = await runAgent(agent, brief, {
        provider,
        registry,
        context: {
          db,
          businessId: task.business_id,
          objectiveId: task.objective_id,
          taskId: task.id,
          agentKey: task.agent_key,
        },
        recordEvent: (type, payload) => event(type, payload),
        requestApproval: async (toolKey, input, decision) => {
          const approval = await createApprovalRequest(db, {
            businessId: task.business_id,
            objectiveId: task.objective_id,
            taskId: task.id,
            actionType: `tool_${toolKey.replace(/\./g, "_")}`,
            riskClass: agent.tools.find((tool) => tool.key === toolKey)?.riskClass ?? "sensitive",
            requiredRole:
              decision.decision === "require_approval" ? decision.requiredRole : "owner",
            summary: `${agent.name} requests permission to run ${toolKey}.`,
            payload: { tool: toolKey, input },
            requestedByAgent: agent.key,
          });
          return approval.id;
        },
      });

      // Completion, fan-out and status are one transaction (see onTaskSucceeded).
      const completed = await withTransaction(db, async (client) => {
        const finished = await client.query(
          `update public.agent_tasks
              set status = 'succeeded', output = $4, cost_tokens = $5, config_version = $6,
                  finished_at = now(), lease_owner = null, lease_expires_at = null, error = null
            where business_id = $1 and id = $2 and lease_owner = $3 and status = 'running'`,
          [
            task.business_id,
            task.id,
            this.workerId,
            JSON.stringify(result),
            result.tokens,
            agent.configVersion,
          ],
        );
        if (!finished.rowCount) return false;
        await onTaskSucceeded(client, task);
        await recordTaskEvent(client, task.business_id, task.id, "status_change", {
          status: "succeeded",
          tokens: result.tokens,
          steps: result.steps,
        });
        await refreshObjectiveStatus(client, task.business_id, task.objective_id);
        return true;
      });
      if (!completed) {
        this.log("lease lost before completion; result discarded", { taskId: task.id });
      }
    } catch (error) {
      await this.fail(task, error);
    } finally {
      clearInterval(heartbeat);
    }
  }

  private async fail(task: ClaimedTask, error: unknown): Promise<void> {
    const { db } = this.options;
    const message = error instanceof Error ? error.message : String(error);
    // Budget, permission and configuration errors will not improve with a retry.
    const permanent =
      error instanceof EngineError &&
      ["budget_exceeded", "forbidden", "not_found", "invalid"].includes(error.code);
    const exhausted = task.attempts >= task.max_attempts;
    const status = permanent ? "failed" : exhausted ? "dead" : "queued";
    const backoffSeconds = Math.min(2 ** task.attempts * 10, 600);

    const updated = await db.query(
      `update public.agent_tasks
          set status = $4, error = $5, lease_owner = null, lease_expires_at = null,
              run_after = case when $4 = 'queued' then now() + make_interval(secs => $6) else run_after end,
              finished_at = case when $4 = 'queued' then null else now() end
        where business_id = $1 and id = $2 and lease_owner = $3 and status = 'running'`,
      [task.business_id, task.id, this.workerId, status, message.slice(0, 2000), backoffSeconds],
    );
    if (!updated.rowCount) return;
    await recordTaskEvent(db, task.business_id, task.id, "error", { message, permanent });
    await recordTaskEvent(db, task.business_id, task.id, "status_change", {
      status,
      retryInSeconds: status === "queued" ? backoffSeconds : undefined,
    });
    this.log("task failed", { taskId: task.id, status, message });
    if (status !== "queued") await refreshObjectiveStatus(db, task.business_id, task.objective_id);
  }

  private async buildBrief(task: ClaimedTask): Promise<string> {
    const { rows } = await this.options.db.query<{
      agent_key: string;
      title: string;
      output: { text?: string } | null;
      status: string;
      error: string | null;
    }>(
      `select agent_key, title, output, status, error from public.agent_tasks
        where business_id = $1 and id = any($2) order by finished_at`,
      [task.business_id, task.depends_on],
    );
    const previous = rows
      .map((row) =>
        row.status === "succeeded"
          ? `- ${row.title} (${row.agent_key}): ${row.output?.text ?? "(no summary)"}`
          : `- ${row.title} (${row.agent_key}): did not finish (${row.error ?? row.status}). Work with what the other steps found.`,
      )
      .join("\n");
    const input = task.input as { prospectId?: string; prospectName?: string; website?: string };
    const prospect = input.prospectId
      ? [
          `Prospect: ${input.prospectName ?? ""}`,
          `Prospect ID: ${input.prospectId}`,
          `Website: ${input.website ?? "(none)"}`,
          "Fetch the website (and at most a few relevant pages such as contact or about), then record what the evidence shows with prospects.update_profile, citing evidenceIds.",
        ].join("\n")
      : "";
    return [
      `Objective: ${task.input.objective ?? ""}`,
      `Your task: ${task.title}`,
      prospect,
      previous ? `Results from earlier steps:\n${previous}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }
}
