import { Router, type NextFunction, type RequestHandler, type Response } from "express";
import type pg from "pg";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { loadEffectiveAgent } from "../engine/agents/registry.js";
import { EngineError } from "../engine/db.js";
import { decideApproval } from "../engine/governance/approvals.js";
import { recordAudit } from "../engine/governance/audit.js";
import { applyApprovalToObjective, createObjective } from "../engine/orchestrator.js";

export interface EngineRouterOptions {
  /** Returns the engine pool; throws if the engine is not configured. */
  getDb: () => pg.Pool;
  /** Authentication middleware that sets req.auth (requireAuth in production). */
  authenticate: RequestHandler;
  /** Optional hook to run queued work immediately (inline worker mode). */
  onWork?: () => void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isManager(req: AuthenticatedRequest) {
  return req.auth?.role === "owner" || req.auth?.role === "admin";
}

function idParam(value: unknown): string | null {
  return typeof value === "string" && UUID.test(value) ? value : null;
}

function sendError(res: Response, error: unknown, fallback: string) {
  if (error instanceof EngineError) {
    const status = { not_found: 404, forbidden: 403, conflict: 409, invalid: 400 }[
      error.code as "not_found" | "forbidden" | "conflict" | "invalid"
    ];
    if (status) return res.status(status).json({ message: error.message });
  }
  if (error instanceof Error && error.message.includes("DATABASE_URL")) {
    return res.status(503).json({ message: "The AI engine is not configured on this server." });
  }
  console.error(fallback, error);
  return res.status(500).json({ message: fallback });
}

const objectiveBody = z.object({ text: z.string().trim().min(10).max(4000) }).strict();
const decisionBody = z
  .object({
    decision: z.enum(["approved", "rejected"]),
    note: z.string().trim().max(2000).optional(),
  })
  .strict();
const agentConfigBody = z
  .object({
    enabled: z.boolean().optional(),
    instructionsAddendum: z.string().max(4000).optional(),
  })
  .strict();

/**
 * /api/engine — objectives, tasks, approvals and agent configuration. The business is
 * always req.auth.businessId; IDs in paths are looked up within it, so another
 * business's records are simply "not found".
 */
export function createEngineRouter(options: EngineRouterOptions): Router {
  const router = Router();
  router.use(options.authenticate);
  const db = () => options.getDb();
  const ip = (req: AuthenticatedRequest) => req.ip ?? null;

  router.get("/agents", async (req: AuthenticatedRequest, res) => {
    try {
      const { rows } = await db().query<{ key: string }>(
        "select key from public.agent_definitions where status = 'active' order by key",
      );
      const agents = await Promise.all(
        rows.map((row) => loadEffectiveAgent(db(), req.auth!.businessId, row.key)),
      );
      res.json({
        agents: agents.map(({ systemPrompt: _prompt, ...agent }) => agent),
      });
    } catch (error) {
      sendError(res, error, "Failed to load agents.");
    }
  });

  router.patch("/agents/:key", async (req: AuthenticatedRequest, res) => {
    if (!isManager(req)) {
      return res.status(403).json({ message: "Only owners and admins can configure agents." });
    }
    const body = agentConfigBody.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ message: "Invalid agent configuration." });
    try {
      const { rows } = await db().query(
        `insert into public.business_agent_configs
           (business_id, agent_definition_id, template_version, enabled, instructions_addendum, updated_by)
         select $1, a.id, a.version, coalesce($3, true), coalesce($4, ''), $5
           from public.agent_definitions a where a.key = $2 and a.status = 'active'
         on conflict (business_id, agent_definition_id) do update
           set enabled = coalesce($3, business_agent_configs.enabled),
               instructions_addendum = coalesce($4, business_agent_configs.instructions_addendum),
               updated_by = $5,
               config_version = business_agent_configs.config_version + 1
         returning enabled, instructions_addendum, config_version`,
        [
          req.auth!.businessId,
          String(req.params.key),
          body.data.enabled ?? null,
          body.data.instructionsAddendum ?? null,
          req.auth!.userId,
        ],
      );
      if (!rows[0]) return res.status(404).json({ message: "Agent not found." });
      await recordAudit(db(), {
        businessId: req.auth!.businessId,
        actorType: "user",
        actorId: req.auth!.userId,
        action: "agent.configured",
        targetType: "agent",
        targetId: String(req.params.key),
        ip: ip(req),
        metadata: { ...body.data, configVersion: rows[0].config_version },
      });
      res.json({ config: rows[0] });
    } catch (error) {
      sendError(res, error, "Failed to update agent.");
    }
  });

  router.post("/objectives", async (req: AuthenticatedRequest, res) => {
    const body = objectiveBody.safeParse(req.body ?? {});
    if (!body.success) {
      return res.status(400).json({ message: "Describe the objective in 10 to 4000 characters." });
    }
    try {
      const { objective } = await createObjective(db(), {
        businessId: req.auth!.businessId,
        userId: req.auth!.userId,
        text: body.data.text,
        ip: ip(req),
      });
      options.onWork?.();
      res.status(201).json({ objective });
    } catch (error) {
      sendError(res, error, "Failed to create objective.");
    }
  });

  router.get("/objectives", async (req: AuthenticatedRequest, res) => {
    try {
      const { rows } = await db().query(
        `select o.id, o.text, o.status, o.created_at, o.updated_at, o.completed_at,
                count(t.id)::int as tasks_total,
                count(t.id) filter (where t.status = 'succeeded')::int as tasks_succeeded,
                (select count(*)::int from public.approval_requests a
                  where a.business_id = o.business_id and a.objective_id = o.id
                    and a.status = 'pending') as approvals_pending
           from public.objectives o
           left join public.agent_tasks t on t.business_id = o.business_id and t.objective_id = o.id
          where o.business_id = $1
          group by o.id
          order by o.created_at desc
          limit 50`,
        [req.auth!.businessId],
      );
      res.json({ objectives: rows });
    } catch (error) {
      sendError(res, error, "Failed to load objectives.");
    }
  });

  router.get("/objectives/:id", async (req: AuthenticatedRequest, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(404).json({ message: "Objective not found." });
    try {
      const businessId = req.auth!.businessId;
      const objective = await db().query(
        "select * from public.objectives where business_id = $1 and id = $2",
        [businessId, id],
      );
      if (!objective.rows[0]) return res.status(404).json({ message: "Objective not found." });
      const [tasks, approvals] = await Promise.all([
        db().query(
          `select id, agent_key, title, status, attempts, max_attempts, depends_on, output,
                  error, cost_tokens, created_at, started_at, finished_at, run_after
             from public.agent_tasks where business_id = $1 and objective_id = $2
            order by created_at`,
          [businessId, id],
        ),
        db().query(
          `select id, action_type, risk_class, required_role, summary, payload, status,
                  requested_by_agent, decided_by, decided_at, decision_note, expires_at, created_at
             from public.approval_requests where business_id = $1 and objective_id = $2
            order by created_at`,
          [businessId, id],
        ),
      ]);
      res.json({ objective: objective.rows[0], tasks: tasks.rows, approvals: approvals.rows });
    } catch (error) {
      sendError(res, error, "Failed to load objective.");
    }
  });

  router.get("/tasks/:id/events", async (req: AuthenticatedRequest, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(404).json({ message: "Task not found." });
    try {
      const { rows } = await db().query(
        `select e.id, e.type, e.payload, e.created_at
           from public.agent_task_events e
           join public.agent_tasks t on t.business_id = e.business_id and t.id = e.task_id
          where e.business_id = $1 and e.task_id = $2
          order by e.id
          limit 500`,
        [req.auth!.businessId, id],
      );
      res.json({ events: rows });
    } catch (error) {
      sendError(res, error, "Failed to load task timeline.");
    }
  });

  router.get("/approvals", async (req: AuthenticatedRequest, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : "pending";
    if (!["pending", "approved", "rejected", "expired", "superseded", "all"].includes(status)) {
      return res.status(400).json({ message: "Invalid status filter." });
    }
    try {
      const { rows } = await db().query(
        `select a.id, a.objective_id, a.action_type, a.risk_class, a.required_role, a.summary,
                a.payload, a.status, a.requested_by_agent, a.decided_at, a.decision_note,
                a.expires_at, a.created_at, o.text as objective_text
           from public.approval_requests a
           left join public.objectives o on o.business_id = a.business_id and o.id = a.objective_id
          where a.business_id = $1 and ($2 = 'all' or a.status = $2)
          order by a.created_at desc
          limit 100`,
        [req.auth!.businessId, status],
      );
      res.json({ approvals: rows });
    } catch (error) {
      sendError(res, error, "Failed to load approvals.");
    }
  });

  router.post("/approvals/:id/decision", async (req: AuthenticatedRequest, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(404).json({ message: "Approval request not found." });
    const body = decisionBody.safeParse(req.body ?? {});
    if (!body.success)
      return res.status(400).json({ message: "decision must be approved or rejected." });
    try {
      const approval = await decideApproval(db(), {
        businessId: req.auth!.businessId,
        approvalId: id,
        userId: req.auth!.userId,
        userRole: req.auth!.role,
        decision: body.data.decision,
        note: body.data.note ?? null,
        ip: ip(req),
      });
      await applyApprovalToObjective(db(), approval);
      options.onWork?.();
      res.json({ approval });
    } catch (error) {
      sendError(res, error, "Failed to record the decision.");
    }
  });

  router.use((error: unknown, _req: AuthenticatedRequest, res: Response, _next: NextFunction) => {
    sendError(res, error, "Engine request failed.");
  });

  return router;
}
