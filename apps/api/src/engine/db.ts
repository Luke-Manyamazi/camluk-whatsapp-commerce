import pg from "pg";

/**
 * Direct Postgres access for the engine (ADR-0005). The engine needs transactions and
 * row locks (approvals, task completion), which the Supabase REST client cannot provide.
 * Tenant scoping is explicit: every query in the engine takes a businessId.
 */
export type Queryable = Pick<pg.Pool, "query"> | Pick<pg.PoolClient, "query">;

let pool: pg.Pool | null = null;

/**
 * Checks DATABASE_URL without ever echoing it: the URL carries the database password,
 * and Node's URL errors include the full input, which would end up in the logs.
 */
export function parseDatabaseUrl(url: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(
      "DATABASE_URL is not a valid connection URL. Special characters in the password " +
        "(such as / ! @ # : ?) must be percent-encoded, for example / as %2F and ! as %21.",
    );
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must start with postgres:// or postgresql://");
  }
  return parsed;
}

function sslOptions(url: string): pg.PoolConfig["ssl"] {
  const host = parseDatabaseUrl(url).hostname;
  if (process.env.DATABASE_SSL === "disable" || host === "localhost" || host === "127.0.0.1") {
    return undefined;
  }
  const ca = process.env.DATABASE_SSL_CA;
  return ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false };
}

/** Shared pool for the engine, created on first use from DATABASE_URL. */
export function getEnginePool(): pg.Pool {
  if (pool) return pool;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not configured (required by the AI engine)");
  pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.ENGINE_DB_POOL_MAX ?? 5),
    ssl: sslOptions(url),
  });
  return pool;
}

export async function withTransaction<T>(
  db: pg.Pool,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export class EngineError extends Error {
  constructor(
    message: string,
    readonly code:
      "not_found" | "forbidden" | "conflict" | "invalid" | "budget_exceeded" | "approval_mismatch",
  ) {
    super(message);
    this.name = "EngineError";
  }
}
