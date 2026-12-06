import { Router, type Request, type RequestHandler, type Response } from "express";
import type pg from "pg";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { recordAudit } from "../engine/governance/audit.js";
import {
  loadOutreachSettings,
  outreachSettingsSchema,
  saveOutreachSettings,
} from "../engine/outreach/settings.js";
import { applyUnsubscribe } from "../engine/outreach/unsubscribe.js";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem;color:#0f172a}
button{font:inherit;padding:.6rem 1rem;border-radius:.5rem;border:1px solid #0f172a;background:#0f172a;color:#fff;cursor:pointer}</style>
</head><body>${body}</body></html>`;
}

/**
 * Public opt-out (doc 05 §5.8). GET shows a confirmation button, so link scanners that
 * open URLs do not unsubscribe anyone; POST applies it, which is also what mail clients
 * send for one-click unsubscribe (RFC 8058).
 */
export function createUnsubscribeRouter(options: { getDb: () => pg.Pool }): Router {
  const router = Router();
  const token = (req: Request) => (typeof req.query.t === "string" ? req.query.t : "");

  router.get("/unsubscribe", (req: Request, res: Response) => {
    const t = token(req);
    res.setHeader("Cache-Control", "no-store");
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(t)) {
      return res
        .status(400)
        .type("html")
        .send(page("Invalid link", "<h1>This link is not valid.</h1>"));
    }
    return res.type("html").send(
      page(
        "Unsubscribe",
        `<h1>Stop these emails?</h1><p>We will not email this address again.</p>
<form method="post" action="?t=${encodeURIComponent(t)}"><button type="submit">Unsubscribe</button></form>`,
      ),
    );
  });

  router.post("/unsubscribe", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const oneClick =
      typeof req.body === "object" && req.body !== null && "List-Unsubscribe" in req.body;
    try {
      const result = await applyUnsubscribe(
        options.getDb(),
        token(req),
        oneClick ? "one_click" : "link",
      );
      if (!result.found) {
        return res
          .status(404)
          .type("html")
          .send(page("Not found", "<h1>This link is not valid.</h1>"));
      }
      return res
        .type("html")
        .send(
          page(
            "Unsubscribed",
            `<h1>You are unsubscribed.</h1><p>${escapeHtml(result.businessName ?? "We")} will not email you again.</p>`,
          ),
        );
    } catch (error) {
      console.error("Unsubscribe failed:", error instanceof Error ? error.message : error);
      return res
        .status(500)
        .type("html")
        .send(
          page(
            "Error",
            "<h1>Something went wrong. Please reply to the email with “unsubscribe”.</h1>",
          ),
        );
    }
  });
  return router;
}

/** /api/engine/outreach — sending settings. Going live (not test mode) needs the owner. */
export function createOutreachSettingsRouter(options: {
  getDb: () => pg.Pool;
  authenticate: RequestHandler;
  serverStatus: () => { globallyEnabled: boolean; n8nReady: boolean; from: string | null };
}): Router {
  const router = Router();
  router.use(options.authenticate);

  router.get("/settings", async (req: AuthenticatedRequest, res: Response) => {
    try {
      const loaded = await loadOutreachSettings(options.getDb(), req.auth!.businessId);
      return res.json({ ...loaded, server: options.serverStatus() });
    } catch (error) {
      if (error instanceof Error && error.message.includes("DATABASE_URL")) {
        return res.status(503).json({ message: "The AI engine is not configured on this server." });
      }
      console.error("Loading outreach settings failed:", error);
      return res.status(500).json({ message: "Unable to load outreach settings." });
    }
  });

  router.put("/settings", async (req: AuthenticatedRequest, res: Response) => {
    const role = req.auth!.role;
    if (role !== "owner" && role !== "admin") {
      return res
        .status(403)
        .json({ message: "Only owners and admins can change outreach settings." });
    }
    const parsed = outreachSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ message: parsed.error.issues[0]?.message ?? "Invalid settings." });
    }
    const live = parsed.data.enabled && !parsed.data.testMode;
    if (live && role !== "owner") {
      return res
        .status(403)
        .json({ message: "Only the owner can send to real prospects (turn off test mode)." });
    }
    try {
      const db = options.getDb();
      const before = await loadOutreachSettings(db, req.auth!.businessId);
      await saveOutreachSettings(db, req.auth!.businessId, parsed.data, req.auth!.userId);
      await recordAudit(db, {
        businessId: req.auth!.businessId,
        actorType: "user",
        actorId: req.auth!.userId,
        action: "outreach.settings_updated",
        targetType: "business_outreach_settings",
        targetId: req.auth!.businessId,
        ip: req.ip ?? null,
        metadata: {
          enabled: parsed.data.enabled,
          testMode: parsed.data.testMode,
          wentLive: live && !(before.settings.enabled && !before.settings.testMode),
        },
      });
      return res.json({ settings: parsed.data, isDefault: false, server: options.serverStatus() });
    } catch (error) {
      console.error("Saving outreach settings failed:", error);
      return res.status(500).json({ message: "Unable to save outreach settings." });
    }
  });
  return router;
}
