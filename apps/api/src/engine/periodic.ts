import type pg from "pg";
import { N8nClient, n8nConfigFromEnv } from "./integrations/n8n/client.js";
import { dispatchDueExecutions, sweepTimedOutExecutions } from "./integrations/n8n/executions.js";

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
  return [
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
