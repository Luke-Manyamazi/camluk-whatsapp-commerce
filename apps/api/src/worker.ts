import "dotenv/config";
import { getEnginePool } from "./engine/db.js";
import { createModelProvider } from "./engine/models/index.js";
import { registerOutreachHooks } from "./engine/outreach/hooks.js";
import { enginePeriodicJobs } from "./engine/periodic.js";
import { EngineWorker } from "./engine/queue/worker.js";
import { createDefaultToolRegistry } from "./engine/tools/builtin.js";

/**
 * Standalone engine worker (Render background worker): `npm run start:worker`.
 * Needs DATABASE_URL, plus ANTHROPIC_API_KEY when ENGINE_MODEL_PROVIDER=anthropic.
 */
registerOutreachHooks();
const pool = getEnginePool();
const worker = new EngineWorker({
  db: pool,
  provider: createModelProvider(),
  registry: createDefaultToolRegistry(pool),
  leaseSeconds: Number(process.env.ENGINE_LEASE_SECONDS ?? 120),
  batchSize: Number(process.env.ENGINE_BATCH_SIZE ?? 4),
  periodic: enginePeriodicJobs(pool),
});

worker.start(Number(process.env.ENGINE_POLL_MS ?? 2000));

async function shutdown(signal: string) {
  console.log(JSON.stringify({ level: "info", msg: "shutting down", signal }));
  await worker.stop();
  await pool.end();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
