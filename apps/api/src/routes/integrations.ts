import { Router, type Request, type RequestHandler, type Response } from "express";
import type pg from "pg";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { recordAudit } from "../engine/governance/audit.js";
import type { N8nConfig } from "../engine/integrations/n8n/client.js";
import { applyCallback, startWorkflow } from "../engine/integrations/n8n/executions.js";
import { inboundBatchSchema, ingestInboundEvents } from "../engine/outreach/inbound.js";
import type { ReplyClassifier } from "../engine/outreach/classify.js";
import {
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verifySignature,
} from "../engine/integrations/n8n/signing.js";

export const callbackBody = z
  .object({
    executionId: z.string().uuid(),
    businessId: z.string().uuid(),
    status: z.enum(["succeeded", "failed"]),
    output: z.record(z.string(), z.unknown()).optional(),
    error: z.string().max(2000).optional(),
    n8nExecutionId: z.union([z.string().max(100), z.number()]).optional(),
  })
  .strict();

/**
 * POST /api/integrations/n8n/callback — the only way a run finishes successfully.
 * 401 bad or stale signature · 404 unknown run · 409 business mismatch ·
 * 200 recorded, or acknowledged and ignored for a run that already finished.
 */
export function createN8nCallbackRouter(options: {
  getDb: () => pg.Pool;
  getConfig: () => N8nConfig | null;
  classifier?: () => ReplyClassifier | null;
}): Router {
  const router = Router();

  /** Verifies the callback-secret signature; answers 503/401 itself when it fails. */
  function verified(req: Request & { rawBody?: Buffer }, res: Response): boolean {
    let config: N8nConfig | null;
    try {
      config = options.getConfig();
    } catch {
      config = null;
    }
    if (!config) {
      res.status(503).json({ message: "n8n is not configured." });
      return false;
    }
    const check = verifySignature(
      config.callbackSecret,
      { timestamp: req.header(TIMESTAMP_HEADER), signature: req.header(SIGNATURE_HEADER) },
      req.rawBody ?? Buffer.from(""),
    );
    if (!check.ok) {
      res.status(401).json({ message: "Invalid signature." });
      return false;
    }
    return true;
  }

  router.post("/callback", async (req: Request & { rawBody?: Buffer }, res: Response) => {
    if (!verified(req, res)) return;

    const parsed = callbackBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Invalid callback body." });
    try {
      const outcome = await applyCallback(options.getDb(), {
        ...parsed.data,
        n8nExecutionId:
          parsed.data.n8nExecutionId === undefined ? undefined : String(parsed.data.n8nExecutionId),
      });
      return res.status(outcome.code).json({ result: outcome.result });
    } catch (error) {
      console.error("n8n callback failed:", error instanceof Error ? error.message : error);
      return res.status(500).json({ message: "Callback could not be recorded." });
    }
  });

  // Replies, bounces and complaints forwarded by n8n. The signed businessId scopes all
  // matching; events for messages of another business can never match.
  router.post("/events", async (req: Request & { rawBody?: Buffer }, res: Response) => {
    if (!verified(req, res)) return;
    const parsed = inboundBatchSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Invalid events body." });
    try {
      const db = options.getDb();
      const business = await db.query("select 1 from public.businesses where id = $1", [
        parsed.data.businessId,
      ]);
      if (!business.rowCount) return res.status(404).json({ message: "Unknown business." });
      const result = await ingestInboundEvents(
        db,
        parsed.data.businessId,
        parsed.data.events,
        options.classifier?.() ?? null,
      );
      return res.json(result);
    } catch (error) {
      console.error("n8n events failed:", error instanceof Error ? error.message : error);
      return res.status(500).json({ message: "Events could not be recorded." });
    }
  });
  return router;
}

const testEmailBody = z
  .object({
    subject: z.string().trim().min(3).max(150).optional(),
  })
  .strict();

/** /api/engine/integrations — status and round-trip tests for owners and admins. */
export function createIntegrationsRouter(options: {
  getDb: () => pg.Pool;
  authenticate: RequestHandler;
  getConfig: () => N8nConfig | null;
  outreachFrom?: () => string | null;
  onWork?: () => void;
}): Router {
  const router = Router();
  router.use(options.authenticate);

  const configured = () => {
    try {
      return options.getConfig() !== null;
    } catch {
      return false;
    }
  };
  const isManager = (req: AuthenticatedRequest) =>
    req.auth?.role === "owner" || req.auth?.role === "admin";

  router.get("/n8n", async (req: AuthenticatedRequest, res: Response) => {
    try {
      const db = options.getDb();
      const [definitions, executions] = await Promise.all([
        db.query(
          `select key, name, description, n8n_path, timeout_seconds, max_attempts, enabled
             from public.workflow_definitions order by key`,
        ),
        db.query(
          `select id, workflow_key, status, attempt, error, n8n_execution_id, response,
                  created_at, finished_at
             from public.workflow_executions where business_id = $1
            order by created_at desc limit 20`,
          [req.auth!.businessId],
        ),
      ]);
      return res.json({
        businessId: req.auth!.businessId,
        configured: configured(),
        outreachFrom: options.outreachFrom?.() ?? null,
        workflows: definitions.rows,
        executions: executions.rows,
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes("DATABASE_URL")) {
        return res.status(503).json({ message: "The AI engine is not configured on this server." });
      }
      console.error("Loading integrations failed:", error);
      return res.status(500).json({ message: "Unable to load integrations." });
    }
  });

  async function start(
    req: AuthenticatedRequest,
    res: Response,
    workflowKey: string,
    build: (db: pg.Pool) => Promise<Record<string, unknown> | { error: string }>,
  ) {
    if (!isManager(req))
      return res.status(403).json({ message: "Only owners and admins can run integration tests." });
    if (!configured())
      return res.status(503).json({ message: "n8n is not configured on this server." });
    try {
      const db = options.getDb();
      const input = await build(db);
      if ("error" in input) return res.status(400).json({ message: input.error });
      const execution = await startWorkflow(db, {
        businessId: req.auth!.businessId,
        workflowKey,
        input,
        createdBy: req.auth!.userId,
      });
      await recordAudit(db, {
        businessId: req.auth!.businessId,
        actorType: "user",
        actorId: req.auth!.userId,
        action: `integration.${workflowKey}_test`,
        targetType: "workflow_execution",
        targetId: execution.id,
        ip: req.ip ?? null,
      });
      options.onWork?.();
      return res.status(202).json({ execution: { id: execution.id, status: execution.status } });
    } catch (error) {
      console.error("Starting integration test failed:", error);
      return res.status(500).json({ message: "Unable to start the test." });
    }
  }

  router.post("/n8n/test", (req: AuthenticatedRequest, res: Response) =>
    start(req, res, "echo", async () => ({
      message: "EzGro round-trip check",
      requestedAt: new Date().toISOString(),
    })),
  );

  // Sends only to the signed-in user's own address: this endpoint cannot email anyone else.
  router.post("/n8n/test-email", (req: AuthenticatedRequest, res: Response) => {
    const parsed = testEmailBody.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ message: "Invalid request." });
    return start(req, res, "send_email", async (db) => {
      const from = options.outreachFrom?.() ?? null;
      if (!from) return { error: "Set OUTREACH_FROM on the API service first." };
      const user = await db.query<{ email: string | null }>(
        "select email from auth.users where id = $1",
        [req.auth!.userId],
      );
      const to = user.rows[0]?.email;
      if (!to) return { error: "Your account has no email address." };
      return {
        from,
        to,
        subject: parsed.data.subject ?? "EzGro BusinessOS: test email",
        text:
          "This is a test email from the EzGro BusinessOS AI Business Engine.\n\n" +
          "If you can read it, the API → n8n → email provider → callback path works.",
        purpose: "test",
      };
    });
  });

  return router;
}
