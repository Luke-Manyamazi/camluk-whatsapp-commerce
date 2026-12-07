import "dotenv/config";
import express, { type Request } from "express";
import cors from "cors";
import servicesRouter from "./routes/services.js";
import conversationsRouter from "./routes/conversations.js";
import messagesRouter from "./routes/messages.js";
import leadsRouter from "./routes/leads.js";
import customersRouter from "./routes/customers.js";
import whatsappRouter from "./routes/whatsapp.js";
import automationRouter from "./routes/automation.js";
import settingsRouter from "./routes/settings.js";
import platformRouter from "./routes/platform.js";
import platformStaffRouter from "./routes/platform-staff.js";
import platformMembersRouter from "./routes/platform-members.js";
import platformOnboardingRouter from "./routes/platform-onboarding.js";
import businessesRouter from "./routes/businesses.js";
import { createEngineRouter } from "./routes/engine.js";
import { getEnginePool } from "./engine/db.js";
import { createModelProvider } from "./engine/models/index.js";
import { enginePeriodicJobs } from "./engine/periodic.js";
import { n8nConfigFromEnv } from "./engine/integrations/n8n/client.js";
import { createIntegrationsRouter, createN8nCallbackRouter } from "./routes/integrations.js";
import { createOutreachSettingsRouter, createUnsubscribeRouter } from "./routes/outreach.js";
import { createCampaignsRouter, createRepliesRouter } from "./routes/campaigns.js";
import { registerOutreachHooks } from "./engine/outreach/hooks.js";
import { replyClassifierFromEnv } from "./engine/outreach/classify.js";
import { EngineWorker } from "./engine/queue/worker.js";
import { createDefaultToolRegistry } from "./engine/tools/builtin.js";
import { requireAuth } from "./middleware/auth.js";
import {
  apiRateLimit,
  securityHeaders,
  validateProductionSecurityConfig,
  webhookRateLimit,
} from "./middleware/security.js";

validateProductionSecurityConfig();
registerOutreachHooks();
const n8nReady = () => {
  try {
    return n8nConfigFromEnv() !== null;
  } catch {
    return false;
  }
};
const app = express();
const PORT = Number(process.env.PORT || 4000);
const allowedOrigins = (process.env.CORS_ORIGINS || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
app.disable("x-powered-by");
app.set("trust proxy", process.env.TRUST_PROXY === "true");
app.use(securityHeaders);
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error("Origin is not allowed by CORS."));
    },
  }),
);
app.use(
  express.json({
    limit: "1mb",
    verify: (req: Request, _res, buffer) => {
      req.rawBody = Buffer.from(buffer);
    },
  }),
);
app.get("/health", (_req, res) => res.json({ status: "ok" }));
app.get("/api/auth/test", requireAuth, (req, res) =>
  res.json({ authenticated: true, auth: req.auth }),
);
app.use("/api/whatsapp/webhook", webhookRateLimit);
app.use("/api/integrations/n8n", webhookRateLimit);
app.use("/api/outreach", webhookRateLimit, express.urlencoded({ extended: false, limit: "2kb" }));
app.use("/api", apiRateLimit);
app.use("/api/platform", platformStaffRouter);
app.use("/api/platform", platformMembersRouter);
app.use("/api/platform", platformRouter);
app.use("/api/platform/onboarding", platformOnboardingRouter);
app.use("/api/businesses", businessesRouter);
app.use("/api/services", servicesRouter);
app.use("/api/conversations", conversationsRouter);
app.use("/api/messages", messagesRouter);
app.use("/api/leads", leadsRouter);
app.use("/api/customers", customersRouter);
app.use("/api/whatsapp", whatsappRouter);
app.use("/api/automation", automationRouter);
app.use("/api/settings", settingsRouter);
app.use(
  "/api/integrations/n8n",
  createN8nCallbackRouter({
    getDb: getEnginePool,
    getConfig: () => n8nConfigFromEnv(),
    classifier: () => replyClassifierFromEnv(),
  }),
);
app.use("/api/outreach", createUnsubscribeRouter({ getDb: getEnginePool }));
app.use(
  "/api/engine/outreach",
  createOutreachSettingsRouter({
    getDb: getEnginePool,
    authenticate: requireAuth,
    serverStatus: () => ({
      globallyEnabled: process.env.OUTREACH_ENABLED?.trim() === "true",
      n8nReady: n8nReady(),
      from: process.env.OUTREACH_FROM?.trim() || null,
    }),
  }),
);
app.use(
  "/api/engine/integrations",
  createIntegrationsRouter({
    getDb: getEnginePool,
    authenticate: requireAuth,
    getConfig: () => n8nConfigFromEnv(),
    outreachFrom: () => process.env.OUTREACH_FROM?.trim() || null,
  }),
);
app.use(
  "/api/engine/campaigns",
  createCampaignsRouter({ getDb: getEnginePool, authenticate: requireAuth }),
);
app.use(
  "/api/engine/replies",
  createRepliesRouter({ getDb: getEnginePool, authenticate: requireAuth }),
);
app.use("/api/engine", createEngineRouter({ getDb: getEnginePool, authenticate: requireAuth }));

// Staging/development: run the engine worker inside the API process
// (ENGINE_INLINE_WORKER=true). Production runs it as a separate Render background worker.
// A misconfigured engine must not take the rest of the API down with it.
if (process.env.ENGINE_INLINE_WORKER === "true" && process.env.DATABASE_URL) {
  try {
    new EngineWorker({
      db: getEnginePool(),
      provider: createModelProvider(),
      registry: createDefaultToolRegistry(getEnginePool()),
      periodic: enginePeriodicJobs(getEnginePool()),
    }).start(Number(process.env.ENGINE_POLL_MS ?? 3000));
  } catch (error) {
    console.error(
      "AI engine worker not started:",
      error instanceof Error ? error.message : "unknown error",
    );
  }
}
app.use((error: unknown, _req: Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof Error && error.message.includes("CORS")) {
    res.status(403).json({ error: "Forbidden", message: "Origin is not allowed." });
    return;
  }
  console.error("Unhandled API error:", error);
  res.status(500).json({ error: "Internal Server Error", message: "Internal server error." });
});
app.listen(PORT, () => console.log(`API server running on port ${PORT}`));
declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
    }
  }
}
