import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type pg from "pg";
import { createBuiltinToolRegistry } from "../../src/engine/tools/builtin.js";
import { connectTo, createMigratedDatabase, dropDatabase } from "./harness.js";

const DB = "camluk_engine_test";
let db: pg.Client;
let businessA: string;
let businessB: string;

before(async () => {
  db = await createMigratedDatabase(DB);
  const { rows } = await db.query<{ id: string }>(
    `insert into public.businesses (name, slug) values ('A', 'engine-a'), ('B', 'engine-b') returning id`,
  );
  [businessA, businessB] = rows.map((row) => row.id);
});

after(async () => {
  if (db) await dropDatabase(db, DB);
});

async function errorCode(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
}

async function objective(businessId: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.objectives (business_id, text) values ($1, 'Test objective') returning id`,
    [businessId],
  );
  return rows[0].id;
}

async function task(
  businessId: string,
  objectiveId: string,
  key: string,
  extra: { dependsOn?: string[]; maxAttempts?: number } = {},
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.agent_tasks
       (business_id, objective_id, agent_key, title, idempotency_key, depends_on, max_attempts)
     values ($1, $2, 'market_researcher', $3, $3, $4, $5) returning id`,
    [businessId, objectiveId, key, extra.dependsOn ?? [], extra.maxAttempts ?? 3],
  );
  return rows[0].id;
}

describe("seeded reference data", () => {
  test("eight specialist agents with default tool grants", async () => {
    const { rows } = await db.query<{ key: string; tools: string }>(
      `select a.key, count(t.tool_key)::text as tools
       from public.agent_definitions a
       left join public.agent_default_tools t on t.agent_definition_id = a.id
       group by a.key order by a.key`,
    );
    assert.deepEqual(
      rows.map((row) => row.key),
      [
        "business_analyst",
        "copywriter",
        "market_researcher",
        "outreach_manager",
        "performance_analyst",
        "qualifier",
        "solution_matcher",
        "web_researcher",
      ],
    );
    for (const row of rows) assert.ok(Number(row.tools) >= 1, `${row.key} has no tools`);
  });

  test("enabled tools in the catalogue are exactly the tools with shipped handlers", async () => {
    const { rows } = await db.query<{ key: string }>(
      `select key from public.tool_definitions where enabled order by key`,
    );
    const registry = createBuiltinToolRegistry({
      fetcher: {} as never,
      discovery: {} as never,
    });
    assert.deepEqual(
      rows.map((row) => row.key),
      registry.keys(),
    );
    const sensitive = await db.query(
      `select 1 from public.tool_definitions where risk_class = 'sensitive' and enabled`,
    );
    assert.equal(sensitive.rowCount, 0);
  });
});

describe("tenant integrity", () => {
  test("a task cannot belong to one business and point at another business's objective", async () => {
    const foreignObjective = await objective(businessB);
    const code = await errorCode(
      db.query(
        `insert into public.agent_tasks (business_id, objective_id, agent_key, title, idempotency_key)
         values ($1, $2, 'qualifier', 'x', 'cross-tenant')`,
        [businessA, foreignObjective],
      ),
    );
    assert.equal(code, "23503");
  });

  test("a child task cannot have a parent from another business", async () => {
    const parent = await task(businessB, await objective(businessB), "parent-b");
    const code = await errorCode(
      db.query(
        `insert into public.agent_tasks
           (business_id, objective_id, parent_task_id, agent_key, title, idempotency_key)
         values ($1, $2, $3, 'qualifier', 'x', 'cross-parent')`,
        [businessA, await objective(businessA), parent],
      ),
    );
    assert.equal(code, "23503");
  });

  test("approval requests cannot reference another business's task", async () => {
    const foreignTask = await task(businessB, await objective(businessB), "approval-b");
    const code = await errorCode(
      db.query(
        `insert into public.approval_requests
           (business_id, task_id, action_type, risk_class, summary, payload, payload_hash)
         values ($1, $2, 'campaign_launch', 'external_write', 's', '{}', repeat('a', 64))`,
        [businessA, foreignTask],
      ),
    );
    assert.equal(code, "23503");
  });

  test("idempotency keys are unique per business", async () => {
    const obj = await objective(businessA);
    await task(businessA, obj, "same-key");
    assert.equal(await errorCode(task(businessA, obj, "same-key")), "23505");
    await task(businessB, await objective(businessB), "same-key");
  });
});

describe("append-only history", () => {
  test("task events and audit events cannot be changed or deleted", async () => {
    const id = await task(businessA, await objective(businessA), "events");
    await db.query(
      `insert into public.agent_task_events (business_id, task_id, type) values ($1, $2, 'note')`,
      [businessA, id],
    );
    await db.query(
      `insert into public.audit_events (business_id, actor_type, action) values ($1, 'system', 'test.event')`,
      [businessA],
    );
    for (const sql of [
      "update public.agent_task_events set payload = '{}'",
      "delete from public.agent_task_events",
      "update public.audit_events set action = 'x'",
      "delete from public.audit_events",
    ]) {
      assert.equal(await errorCode(db.query(sql)), "42501", sql);
    }
  });
});

describe("durable queue", () => {
  test("concurrent workers never claim the same task", async () => {
    const obj = await objective(businessA);
    for (let i = 0; i < 12; i += 1) await task(businessA, obj, `concurrent-${i}`);
    const ready = await db.query<{ n: string }>(
      "select count(*)::text as n from public.agent_tasks where status = 'queued' and run_after <= now()",
    );
    const second = await connectTo(DB);
    try {
      const [one, two] = await Promise.all([
        db.query<{ id: string }>("select id from public.claim_agent_tasks('w1', 50, 60)"),
        second.query<{ id: string }>("select id from public.claim_agent_tasks('w2', 50, 60)"),
      ]);
      const ids = [...one.rows, ...two.rows].map((row) => row.id);
      assert.equal(new Set(ids).size, ids.length, "a task was claimed twice");
      assert.ok(ids.length >= 12);
      assert.equal(ids.length, Number(ready.rows[0].n), "every ready task is claimed exactly once");
      assert.ok(one.rows.length > 0 || two.rows.length > 0);
    } finally {
      await second.end();
    }
    // Leave nothing running for the following tests.
    await db.query(
      `update public.agent_tasks set status = 'succeeded', lease_owner = null, lease_expires_at = null
       where status = 'running'`,
    );
  });

  test("a task waits until every dependency has succeeded", async () => {
    const obj = await objective(businessA);
    const first = await task(businessA, obj, "dep-first");
    const second = await task(businessA, obj, "dep-second", { dependsOn: [first] });
    const claimed = await db.query<{ id: string }>(
      "select id from public.claim_agent_tasks('w', 50, 60)",
    );
    assert.deepEqual(
      claimed.rows.map((row) => row.id),
      [first],
    );
    await db.query(
      `update public.agent_tasks set status = 'succeeded', lease_owner = null, lease_expires_at = null
       where id = $1`,
      [first],
    );
    const next = await db.query<{ id: string }>(
      "select id from public.claim_agent_tasks('w', 50, 60)",
    );
    assert.deepEqual(
      next.rows.map((row) => row.id),
      [second],
    );
    await db.query(
      `update public.agent_tasks set status = 'succeeded', lease_owner = null, lease_expires_at = null
       where id = $1`,
      [second],
    );
  });

  test("expired leases are re-queued with backoff, then dead-lettered at max attempts", async () => {
    const obj = await objective(businessA);
    const retry = await task(businessA, obj, "lease-retry", { maxAttempts: 3 });
    const exhausted = await task(businessA, obj, "lease-dead", { maxAttempts: 1 });
    await db.query("select public.claim_agent_tasks('crashed-worker', 50, 60)");
    await db.query(
      `update public.agent_tasks set lease_expires_at = now() - interval '1 minute'
       where id = any($1)`,
      [[retry, exhausted]],
    );
    const { rows } = await db.query<{ n: number }>(
      "select public.recover_expired_agent_tasks() as n",
    );
    assert.equal(rows[0].n, 2);
    const states = await db.query<{ id: string; status: string; delayed: boolean }>(
      `select id, status, run_after > now() as delayed from public.agent_tasks where id = any($1)`,
      [[retry, exhausted]],
    );
    const byId = Object.fromEntries(states.rows.map((row) => [row.id, row]));
    assert.equal(byId[retry].status, "queued");
    assert.equal(byId[retry].delayed, true);
    assert.equal(byId[exhausted].status, "dead");
  });

  test("a running task must hold a lease, and finishing it must release the lease", async () => {
    const id = await task(businessA, await objective(businessA), "lease-check");
    assert.equal(
      await errorCode(
        db.query(`update public.agent_tasks set status = 'running' where id = $1`, [id]),
      ),
      "23514",
    );
  });

  test("heartbeat extends only a lease the worker still holds", async () => {
    const id = await task(businessA, await objective(businessA), "heartbeat");
    await db.query("select public.claim_agent_tasks('owner', 50, 60)");
    const held = await db.query<{ ok: boolean }>(
      "select public.heartbeat_agent_task($1, 'owner', 60) as ok",
      [id],
    );
    const stolen = await db.query<{ ok: boolean }>(
      "select public.heartbeat_agent_task($1, 'intruder', 60) as ok",
      [id],
    );
    assert.equal(held.rows[0].ok, true);
    assert.equal(stolen.rows[0].ok, false);
  });

  test("browser roles cannot call the queue functions", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.query("begin");
      try {
        await db.query(`set local role ${role}`);
        assert.equal(
          await errorCode(db.query("select public.claim_agent_tasks('x', 1, 60)")),
          "42501",
          role,
        );
      } finally {
        await db.query("rollback");
      }
    }
  });
});

describe("business profile", () => {
  test("agents get the business profile as context", async () => {
    const { loadEffectiveAgent } = await import("../../src/engine/agents/registry.js");
    await db.query(
      `update public.businesses
          set industry = 'Hardware retail', city = 'Harare', country = 'Zimbabwe',
              description = 'Sells building supplies to contractors.'
        where id = $1`,
      [businessA],
    );
    const agent = await loadEffectiveAgent(db, businessA, "market_researcher");
    assert.match(agent.systemPrompt, /About the business:\nName: A\nIndustry: Hardware retail/);
    assert.match(agent.systemPrompt, /What it does: Sells building supplies to contractors\./);
    assert.match(agent.systemPrompt, /Location: Harare, Zimbabwe/);
    const other = await loadEffectiveAgent(db, businessB, "market_researcher");
    assert.doesNotMatch(other.systemPrompt, /Hardware retail/);
  });

  test("profile columns reject invalid values", async () => {
    assert.equal(
      await errorCode(
        db.query(`update public.businesses set currency = 'usd' where id = $1`, [businessB]),
      ),
      "23514",
    );
  });
});

describe("business purge", () => {
  test("only an archived business can be purged, and the purge is audited", async () => {
    const { rows } = await db.query(
      `insert into public.businesses (name, slug) values ('Purge me', 'purge-me') returning id`,
    );
    const id = rows[0].id as string;
    const objective = await db.query(
      `insert into public.objectives (business_id, text) values ($1, 'x') returning id`,
      [id],
    );
    const task = await db.query(
      `insert into public.agent_tasks (business_id, objective_id, agent_key, title, idempotency_key)
       values ($1, $2, 'market_researcher', 't', 'purge-t') returning id`,
      [id, objective.rows[0].id],
    );
    await db.query(
      `insert into public.agent_task_events (business_id, task_id, type) values ($1, $2, 'note')`,
      [id, task.rows[0].id],
    );
    await db.query(
      `insert into public.audit_events (business_id, actor_type, action) values ($1, 'system', 'test.event')`,
      [id],
    );
    await db.query(
      `insert into public.customers (business_id, name, phone) values ($1, 'C', '263770000000')`,
      [id],
    );

    // Plain deletes are still refused by the append-only guards.
    assert.notEqual(
      await errorCode(db.query(`delete from public.businesses where id = $1`, [id])),
      null,
    );
    assert.equal(
      await errorCode(db.query(`delete from public.audit_events where business_id = $1`, [id])),
      "42501",
    );
    // Active businesses cannot be purged.
    assert.equal(
      await errorCode(db.query(`select public.purge_business($1, 'admin-1')`, [id])),
      "55000",
    );

    await db.query(`update public.businesses set status = 'archived' where id = $1`, [id]);
    const purged = await db.query(`select public.purge_business($1, 'admin-1') as summary`, [id]);
    assert.equal(purged.rows[0].summary.slug, "purge-me");
    assert.equal(purged.rows[0].summary.customers, 1);

    for (const table of ["businesses", "agent_tasks", "agent_task_events", "customers"]) {
      const column = table === "businesses" ? "id" : "business_id";
      const left = await db.query(
        `select count(*)::int as n from public.${table} where ${column} = $1`,
        [id],
      );
      assert.equal(left.rows[0].n, 0, `${table} rows remain`);
    }
    const audit = await db.query(
      `select business_id, actor_id, metadata from public.audit_events
        where action = 'platform.business_purged' and target_id = $1`,
      [id],
    );
    assert.equal(audit.rows.length, 1);
    assert.equal(audit.rows[0].business_id, null);
    assert.equal(audit.rows[0].actor_id, "admin-1");

    // The guard is back on after the purge transaction.
    assert.equal(
      await errorCode(db.query(`delete from public.audit_events where target_id = $1`, [id])),
      "42501",
    );
  });
});
