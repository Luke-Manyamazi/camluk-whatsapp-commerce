import type pg from "pg";
import { N8nClient, n8nConfigFromEnv } from "./integrations/n8n/client.js";
import { dispatchDueExecutions, sweepTimedOutExecutions } from "./integrations/n8n/executions.js";
import { registerOutreachHooks } from "./outreach/hooks.js";
import { dispatchOutreach } from "./outreach/sender.js";

/** Housekeeping the worker runs on every tick. Jobs whose integration is unconfigured skip. */
export function enginePeriodicJobs(
  pool: pg.Pool,
  env = process.env,
): Array<{ name: string; run: () => Promise<unknown> }> {
  // Read on every tick so configuration changes apply without a restart.
  const n8n = () => {
    const config = n8nConfigFromEnv(env);
    return config ? new N8nClient(config) : null;
  };
  registerOutreachHooks();
  const n8nReady = () => {
    try {
      return n8nConfigFromEnv(env) !== null;
    } catch {
      return false;
    }
  };
  return [
    {
      // Hands due, approved outreach to n8n (creates send_email runs). Off unless
      // OUTREACH_ENABLED=true here and outreach is enabled for the business.
      name: "outreach.dispatch",
      run: () =>
        dispatchOutreach(pool, {
          globallyEnabled: env.OUTREACH_ENABLED?.trim() === "true",
          n8nReady: n8nReady(),
          from: env.OUTREACH_FROM?.trim() || null,
          replyTo: env.OUTREACH_REPLY_TO?.trim() || null,
          publicApiUrl: env.PUBLIC_API_URL?.trim() || env.RENDER_EXTERNAL_URL?.trim() || null,
        }),
    },
    {
      name: "n8n.dispatch",
      run: async () => {
        const current = n8n();
        return current ? dispatchDueExecutions(pool, current) : 0;
      },
    },
    { name: "n8n.timeouts", run: () => sweepTimedOutExecutions(pool) },
  ];
}
