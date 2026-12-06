import { Router, type RequestHandler, type Response } from "express";
import type pg from "pg";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { EngineError } from "../engine/db.js";
import {
  getCampaign,
  listCampaigns,
  listReplies,
  reviewReply,
  setCampaignPaused,
} from "../engine/outreach/reporting.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reviewBody = z
  .object({
    classification: z
      .enum(["interested", "not_now", "wrong_person", "not_interested", "unsubscribe"])
      .optional(),
    handled: z.boolean().optional(),
  })
  .strict()
  .refine(
    (body) => body.classification !== undefined || body.handled !== undefined,
    "Nothing to change.",
  );

function fail(res: Response, error: unknown, fallback: string) {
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

interface RouterOptions {
  getDb: () => pg.Pool;
  authenticate: RequestHandler;
}

/** /api/engine/campaigns — results per campaign, and pause/resume. */
export function createCampaignsRouter(options: RouterOptions): Router {
  const router = Router();
  router.use(options.authenticate);
  const isManager = (req: AuthenticatedRequest) =>
    req.auth?.role === "owner" || req.auth?.role === "admin";

  router.get("/", async (req: AuthenticatedRequest, res: Response) => {
    try {
      return res.json({ campaigns: await listCampaigns(options.getDb(), req.auth!.businessId) });
    } catch (error) {
      return fail(res, error, "Unable to load campaigns.");
    }
  });

  router.get("/:id", async (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id);
    if (!UUID.test(id)) return res.status(404).json({ message: "Campaign not found." });
    try {
      const detail = await getCampaign(options.getDb(), req.auth!.businessId, id);
      if (!detail) return res.status(404).json({ message: "Campaign not found." });
      return res.json(detail);
    } catch (error) {
      return fail(res, error, "Unable to load the campaign.");
    }
  });

  router.post("/:id/:action", async (req: AuthenticatedRequest, res: Response) => {
    if (req.params.action !== "pause" && req.params.action !== "resume") {
      return res.status(404).json({ message: "Not found." });
    }
    if (!isManager(req))
      return res
        .status(403)
        .json({ message: "Only owners and admins can pause or resume campaigns." });
    const id = String(req.params.id);
    if (!UUID.test(id)) return res.status(404).json({ message: "Campaign not found." });
    try {
      const status = await setCampaignPaused(options.getDb(), {
        businessId: req.auth!.businessId,
        campaignId: id,
        paused: req.params.action === "pause",
        userId: req.auth!.userId,
      });
      return res.json({ status });
    } catch (error) {
      return fail(res, error, "Unable to change the campaign.");
    }
  });

  return router;
}

/** /api/engine/replies — the reply inbox and human review. */
export function createRepliesRouter(options: RouterOptions): Router {
  const router = Router();
  router.use(options.authenticate);

  router.get("/", async (req: AuthenticatedRequest, res: Response) => {
    try {
      const open = req.query.filter !== "all";
      return res.json({ replies: await listReplies(options.getDb(), req.auth!.businessId, open) });
    } catch (error) {
      return fail(res, error, "Unable to load replies.");
    }
  });

  router.patch("/:id", async (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id);
    if (!UUID.test(id)) return res.status(404).json({ message: "Reply not found." });
    const parsed = reviewBody.safeParse(req.body);
    if (!parsed.success)
      return res
        .status(400)
        .json({ message: parsed.error.issues[0]?.message ?? "Invalid request." });
    try {
      const reply = await reviewReply(options.getDb(), {
        businessId: req.auth!.businessId,
        eventId: id,
        userId: req.auth!.userId,
        ...parsed.data,
      });
      return res.json({ reply });
    } catch (error) {
      return fail(res, error, "Unable to update the reply.");
    }
  });

  return router;
}
