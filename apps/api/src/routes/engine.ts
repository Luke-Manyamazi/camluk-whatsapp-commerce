import { Router, type NextFunction, type RequestHandler, type Response } from "express";
import type pg from "pg";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { loadEffectiveAgent } from "../engine/agents/registry.js";
import { EngineError } from "../engine/db.js";
import { decideApproval } from "../engine/governance/approvals.js";
import { recordAudit } from "../engine/governance/audit.js";
import { applyApprovalToObjective, createObjective } from "../engine/orchestrator.js";
import {
  allowedObjectiveActions,
  cancelObjective,
  deleteObjective,
  findDuplicateObjective,
  restartObjective,
  retryObjective,
  type ObjectiveAction,
} from "../engine/objective-actions.js";
import { normalizeDomain } from "../engine/research/normalize.js";
import { growthProfileSchema, loadGrowthProfile } from "../engine/growth/profile.js";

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
const restartBody = z.object({ text: z.string().trim().min(10).max(4000).optional() }).strict();

/** The actions the caller may take on an objective (deleting is for owners and admins). */
function actionsFor(
  req: AuthenticatedRequest,
  status: Parameters<typeof allowedObjectiveActions>[0],
  hasApprovedCampaign: boolean,
): ObjectiveAction[] {
  return allowedObjectiveActions(status, hasApprovedCampaign).filter(
    (action) => action !== "delete" || isManager(req),
  );
}
const decisionBody = z
  .object({
    decision: z.enum(["approved", "rejected"]),
    note: z.string().trim().max(2000).optional(),
  })
  .strict();
const blockedDomainBody = z
  .object({
    domain: z.string().trim().min(3).max(255),
    reason: z.string().trim().max(500).optional(),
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
      const duplicate = await findDuplicateObjective(db(), req.auth!.businessId, body.data.text);
      if (duplicate)
        return res.status(409).json({
          message:
            "You already have an objective that says this. Open it to see its results, or run it again from there.",
          existingObjectiveId: duplicate.id,
        });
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
                    and a.status = 'pending') as approvals_pending,
                exists (select 1 from public.approval_requests a
                  where a.business_id = o.business_id and a.objective_id = o.id
                    and a.status = 'approved') as has_approved_campaign
           from public.objectives o
           left join public.agent_tasks t on t.business_id = o.business_id and t.objective_id = o.id
          where o.business_id = $1 and o.archived_at is null
          group by o.id
          order by o.created_at desc
          limit 50`,
        [req.auth!.businessId],
      );
      res.json({
        objectives: rows.map((row) => ({
          ...row,
          actions: actionsFor(req, row.status, row.has_approved_campaign),
        })),
      });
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
        `select * from public.objectives
          where business_id = $1 and id = $2 and archived_at is null`,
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
      const hasApprovedCampaign = approvals.rows.some((row) => row.status === "approved");
      res.json({
        objective: {
          ...objective.rows[0],
          actions: actionsFor(req, objective.rows[0].status, hasApprovedCampaign),
        },
        tasks: tasks.rows,
        approvals: approvals.rows,
      });
    } catch (error) {
      sendError(res, error, "Failed to load objective.");
    }
  });

  router.post("/objectives/:id/retry", async (req: AuthenticatedRequest, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(404).json({ message: "Objective not found." });
    try {
      const objective = await retryObjective(db(), {
        businessId: req.auth!.businessId,
        objectiveId: id,
        userId: req.auth!.userId,
        ip: ip(req),
      });
      options.onWork?.();
      res.json({ objective });
    } catch (error) {
      sendError(res, error, "Failed to retry objective.");
    }
  });

  router.post("/objectives/:id/restart", async (req: AuthenticatedRequest, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(404).json({ message: "Objective not found." });
    const body = restartBody.safeParse(req.body ?? {});
    if (!body.success)
      return res.status(400).json({ message: "Describe the objective in 10 to 4000 characters." });
    try {
      const objective = await restartObjective(db(), {
        businessId: req.auth!.businessId,
        objectiveId: id,
        userId: req.auth!.userId,
        ip: ip(req),
        text: body.data.text,
      });
      options.onWork?.();
      res.json({ objective });
    } catch (error) {
      sendError(res, error, "Failed to restart objective.");
    }
  });

  router.post("/objectives/:id/cancel", async (req: AuthenticatedRequest, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(404).json({ message: "Objective not found." });
    try {
      const objective = await cancelObjective(db(), {
        businessId: req.auth!.businessId,
        objectiveId: id,
        userId: req.auth!.userId,
        ip: ip(req),
      });
      res.json({ objective });
    } catch (error) {
      sendError(res, error, "Failed to stop objective.");
    }
  });

  router.delete("/objectives/:id", async (req: AuthenticatedRequest, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(404).json({ message: "Objective not found." });
    if (!isManager(req))
      return res.status(403).json({ message: "Only owners and admins can delete objectives." });
    try {
      await deleteObjective(db(), {
        businessId: req.auth!.businessId,
        objectiveId: id,
        userId: req.auth!.userId,
        ip: ip(req),
      });
      res.json({ success: true });
    } catch (error) {
      sendError(res, error, "Failed to delete objective.");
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

  router.get("/prospects", async (req: AuthenticatedRequest, res) => {
    const objectiveId = req.query.objectiveId ? idParam(req.query.objectiveId) : null;
    if (req.query.objectiveId && !objectiveId) return res.json({ prospects: [] });
    const status = typeof req.query.status === "string" ? req.query.status : null;
    try {
      const { rows } = await db().query(
        `select p.id, p.name, p.primary_domain, p.website_url, p.city, p.industry, p.status,
                p.source, p.profile->>'summary' as summary, p.created_at,
                (select count(*)::int from public.prospect_evidence e
                  where e.business_id = p.business_id and e.prospect_company_id = p.id) as evidence_count,
                (select count(*)::int from public.prospect_contacts c
                  where c.business_id = p.business_id and c.prospect_company_id = p.id) as contact_count
           from public.prospect_companies p
          where p.business_id = $1
            and ($2::uuid is null or exists (
                  select 1 from public.objective_prospects op
                   where op.business_id = p.business_id and op.prospect_company_id = p.id
                     and op.objective_id = $2))
            and ($3::text is null or p.status = $3)
          order by p.created_at desc
          limit 200`,
        [req.auth!.businessId, objectiveId, status],
      );
      res.json({ prospects: rows });
    } catch (error) {
      sendError(res, error, "Failed to load prospects.");
    }
  });

  router.get("/prospects/:id", async (req: AuthenticatedRequest, res) => {
    const id = idParam(req.params.id);
    if (!id) return res.status(404).json({ message: "Prospect not found." });
    try {
      const businessId = req.auth!.businessId;
      const prospect = await db().query(
        "select * from public.prospect_companies where business_id = $1 and id = $2",
        [businessId, id],
      );
      if (!prospect.rows[0]) return res.status(404).json({ message: "Prospect not found." });
      const [evidence, contacts, objectives, scores, matches, pitches] = await Promise.all([
        db().query(
          `select id, source_url, fetched_at, http_status, robots_allowed, excerpt, extracted_fields
             from public.prospect_evidence where business_id = $1 and prospect_company_id = $2
            order by fetched_at desc limit 50`,
          [businessId, id],
        ),
        db().query(
          `select id, name, role, email, email_type, phone, source_evidence_id, lawful_basis,
                  retention_until
             from public.prospect_contacts where business_id = $1 and prospect_company_id = $2
            order by created_at`,
          [businessId, id],
        ),
        db().query(
          `select o.id, o.text, o.status from public.objective_prospects op
             join public.objectives o on o.business_id = op.business_id and o.id = op.objective_id
            where op.business_id = $1 and op.prospect_company_id = $2
            order by o.created_at desc`,
          [businessId, id],
        ),
        db().query(
          `select score, components, criteria->'explanation' as explanation, disqualified_reason, created_at
             from public.prospect_scores where business_id = $1 and prospect_company_id = $2
            order by created_at desc limit 1`,
          [businessId, id],
        ),
        db().query(
          `select m.fit_score, m.rationale, m.evidence_ids, m.created_at, s.name as service
             from public.prospect_offer_matches m
             join public.services s on s.business_id = m.business_id and s.id = m.service_id
            where m.business_id = $1 and m.prospect_company_id = $2
            order by m.created_at desc limit 1`,
          [businessId, id],
        ),
        db().query(
          `select d.id, d.version, d.subject, d.body, d.status, d.evidence_ids, d.created_at,
                  s.name as service, c.email as contact_email
             from public.pitch_drafts d
             join public.services s on s.business_id = d.business_id and s.id = d.service_id
             left join public.prospect_contacts c on c.business_id = d.business_id and c.id = d.contact_id
            where d.business_id = $1 and d.prospect_company_id = $2
            order by d.created_at desc limit 10`,
          [businessId, id],
        ),
      ]);
      res.json({
        prospect: prospect.rows[0],
        evidence: evidence.rows,
        contacts: contacts.rows,
        objectives: objectives.rows,
        score: scores.rows[0] ?? null,
        match: matches.rows[0] ?? null,
        pitches: pitches.rows,
      });
    } catch (error) {
      sendError(res, error, "Failed to load prospect.");
    }
  });

  router.get("/blocked-domains", async (req: AuthenticatedRequest, res) => {
    try {
      const { rows } = await db().query(
        `select domain, reason, created_at from public.crawl_blocked_domains
          where business_id = $1 order by domain`,
        [req.auth!.businessId],
      );
      res.json({ domains: rows });
    } catch (error) {
      sendError(res, error, "Failed to load blocked domains.");
    }
  });

  router.post("/blocked-domains", async (req: AuthenticatedRequest, res) => {
    if (!isManager(req)) {
      return res.status(403).json({ message: "Only owners and admins can block domains." });
    }
    const body = blockedDomainBody.safeParse(req.body ?? {});
    const domain = body.success ? normalizeDomain(body.data.domain) : null;
    if (!body.success || !domain) return res.status(400).json({ message: "Enter a valid domain." });
    try {
      await db().query(
        `insert into public.crawl_blocked_domains (business_id, domain, reason, created_by)
         values ($1, $2, $3, $4)
         on conflict (business_id, domain) do update set reason = excluded.reason`,
        [req.auth!.businessId, domain, body.data.reason ?? null, req.auth!.userId],
      );
      await recordAudit(db(), {
        businessId: req.auth!.businessId,
        actorType: "user",
        actorId: req.auth!.userId,
        action: "crawl.domain_blocked",
        targetType: "domain",
        targetId: domain,
        ip: ip(req),
        metadata: { reason: body.data.reason ?? null },
      });
      res.status(201).json({ domain });
    } catch (error) {
      sendError(res, error, "Failed to block domain.");
    }
  });

  router.delete("/blocked-domains/:domain", async (req: AuthenticatedRequest, res) => {
    if (!isManager(req)) {
      return res.status(403).json({ message: "Only owners and admins can unblock domains." });
    }
    const domain = normalizeDomain(String(req.params.domain));
    if (!domain) return res.status(404).json({ message: "Domain not found." });
    try {
      const { rowCount } = await db().query(
        "delete from public.crawl_blocked_domains where business_id = $1 and domain = $2",
        [req.auth!.businessId, domain],
      );
      if (!rowCount) return res.status(404).json({ message: "Domain not found." });
      await recordAudit(db(), {
        businessId: req.auth!.businessId,
        actorType: "user",
        actorId: req.auth!.userId,
        action: "crawl.domain_unblocked",
        targetType: "domain",
        targetId: domain,
        ip: ip(req),
      });
      res.status(204).end();
    } catch (error) {
      sendError(res, error, "Failed to unblock domain.");
    }
  });

  router.get("/growth-profile", async (req: AuthenticatedRequest, res) => {
    try {
      const { rows } = await db().query(
        "select 1 from public.business_growth_profiles where business_id = $1",
        [req.auth!.businessId],
      );
      res.json({
        profile: await loadGrowthProfile(db(), req.auth!.businessId),
        isDefault: rows.length === 0,
      });
    } catch (error) {
      sendError(res, error, "Failed to load the growth profile.");
    }
  });

  router.put("/growth-profile", async (req: AuthenticatedRequest, res) => {
    if (!isManager(req)) {
      return res
        .status(403)
        .json({ message: "Only owners and admins can change the growth profile." });
    }
    const parsed = growthProfileSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res
        .status(400)
        .json({ message: parsed.error.issues.map((issue) => issue.message).join("; ") });
    }
    try {
      await db().query(
        `insert into public.business_growth_profiles (business_id, icp, weights, qualify_threshold, updated_by, updated_at)
         values ($1, $2, $3, $4, $5, now())
         on conflict (business_id) do update
           set icp = excluded.icp, weights = excluded.weights,
               qualify_threshold = excluded.qualify_threshold,
               updated_by = excluded.updated_by, updated_at = now()`,
        [
          req.auth!.businessId,
          JSON.stringify(parsed.data.icp),
          JSON.stringify(parsed.data.weights),
          parsed.data.qualifyThreshold,
          req.auth!.userId,
        ],
      );
      await recordAudit(db(), {
        businessId: req.auth!.businessId,
        actorType: "user",
        actorId: req.auth!.userId,
        action: "growth_profile.updated",
        targetType: "growth_profile",
        ip: ip(req),
        metadata: parsed.data,
      });
      res.json({ profile: parsed.data, isDefault: false });
    } catch (error) {
      sendError(res, error, "Failed to save the growth profile.");
    }
  });

  router.use((error: unknown, _req: AuthenticatedRequest, res: Response, _next: NextFunction) => {
    sendError(res, error, "Engine request failed.");
  });

  return router;
}
