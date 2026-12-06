import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import express, { type NextFunction, type Response } from "express";
import type pg from "pg";
import type { AuthenticatedRequest, BusinessRole } from "../../src/middleware/auth.js";
import { N8nClient, type N8nConfig } from "../../src/engine/integrations/n8n/client.js";
import {
  dispatchDueExecutions,
  onExecutionFinished,
  startWorkflow,
  sweepTimedOutExecutions,
  type WorkflowExecution,
} from "../../src/engine/integrations/n8n/executions.js";
import { signPayload, verifySignature } from "../../src/engine/integrations/n8n/signing.js";
import {
  createIntegrationsRouter,
  createN8nCallbackRouter,
} from "../../src/routes/integrations.js";
import { createMigratedDatabase, dropDatabase, poolFor } from "./harness.js";

// doc 05 §5.9 n8n row: bad signature → 401; stale timestamp → 401; unknown execution →
// 404; replay → ignored; business mismatch → 409. Plus signed triggers, retries and
// timeouts against a fake n8n server, and the owner/admin test endpoints.

const DB = "camluk_n8n_test";
const A = "aaaaaaaa-2222-4222-8222-000000000001";
const B = "bbbbbbbb-2222-4222-8222-000000000002";
const OWNER = "00000000-2222-4222-8222-0000000000a1";
const MEMBER = "00000000-2222-4222-8222-0000000000a2";

let admin: pg.Client;
let pool: pg.Pool;
let api: http.Server;
let fakeN8n: http.Server;
let apiBase: string;
let config: N8nConfig;
let n8nStatus = 200;
const received: Array<{ path: string; headers: http.IncomingHttpHeaders; body: string }> = [];
const finished: WorkflowExecution[] = [];

async function listen(server: http.Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function fakeAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const id = req.header("x-test-user");
  if (id !== OWNER && id !== MEMBER) return void res.status(401).json({});
  req.auth = {
    userId: id,
    businessId: A,
    role: (id === OWNER ? "owner" : "member") as BusinessRole,
  };
  next();
}

before(async () => {
  admin = await createMigratedDatabase(DB);
  pool = poolFor(DB);
  await admin.query(
    `insert into auth.users (id, email) values ($1, 'owner@camluk.test'), ($2, 'member@camluk.test')`,
    [OWNER, MEMBER],
  );
  await admin.query(
    `insert into public.businesses (id, name, slug) values ($1, 'A', 'n8n-a'), ($2, 'B', 'n8n-b')`,
    [A, B],
  );

  fakeN8n = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      received.push({ path: req.url ?? "", headers: req.headers, body });
      res.writeHead(n8nStatus, { "content-type": "application/json" });
      res.end(JSON.stringify({ message: "Workflow was started", executionId: 4242 }));
    });
  });
  const n8nBase = await listen(fakeN8n);

  const app = express();
  app.use(
    express.json({
      verify: (req: express.Request & { rawBody?: Buffer }, _res, buffer) => {
        req.rawBody = Buffer.from(buffer);
      },
    }),
  );
  api = http.createServer(app);
  apiBase = await listen(api);
  config = {
    webhookBaseUrl: n8nBase,
    signingSecret: "t".repeat(40),
    callbackSecret: "c".repeat(40),
    callbackUrl: `${apiBase}/api/integrations/n8n/callback`,
  };
  app.use(
    "/api/integrations/n8n",
    createN8nCallbackRouter({ getDb: () => pool, getConfig: () => config }),
  );
  app.use(
    "/api/engine/integrations",
    createIntegrationsRouter({
      getDb: () => pool,
      authenticate: fakeAuth as never,
      getConfig: () => config,
      outreachFrom: () => "Camluk <hello@outreach.camluk.test>",
    }),
  );

  onExecutionFinished("send_email", async (_db, execution) => {
    finished.push(execution);
  });
});

after(async () => {
  await new Promise<void>((resolve) => api?.close(() => resolve()));
  await new Promise<void>((resolve) => fakeN8n?.close(() => resolve()));
  await pool?.end();
  if (admin) await dropDatabase(admin, DB);
});

beforeEach(() => {
  received.length = 0;
  finished.length = 0;
  n8nStatus = 200;
});

async function callback(
  body: Record<string, unknown>,
  options: { secret?: string; timestamp?: number; tamper?: boolean } = {},
) {
  const raw = JSON.stringify(body);
  const timestamp = options.timestamp ?? Math.floor(Date.now() / 1000);
  const signature = signPayload(options.secret ?? config.callbackSecret, timestamp, raw);
  const response = await fetch(`${apiBase}/api/integrations/n8n/callback`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-camluk-timestamp": String(timestamp),
      "x-camluk-signature": signature,
    },
    body: options.tamper ? raw.replace("succeeded", "failed") : raw,
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

async function statusOf(id: string) {
  const { rows } = await pool.query("select * from public.workflow_executions where id = $1", [id]);
  return rows[0] as WorkflowExecution & { next_attempt_at: Date; deadline_at: Date };
}

test("triggers are signed, idempotent and carry no secrets", async () => {
  const execution = await startWorkflow(pool, {
    businessId: A,
    workflowKey: "echo",
    input: { message: "ping" },
  });
  assert.equal(await dispatchDueExecutions(pool, new N8nClient(config)), 1);
  assert.equal(received.length, 1);
  const request = received[0];
  assert.equal(request.path, "/webhook/camluk-echo");
  assert.deepEqual(
    verifySignature(
      config.signingSecret,
      {
        timestamp: request.headers["x-camluk-timestamp"] as string,
        signature: request.headers["x-camluk-signature"] as string,
      },
      request.body,
    ),
    { ok: true },
  );
  assert.equal(request.headers["x-camluk-idempotency-key"], execution.id);
  const body = JSON.parse(request.body);
  assert.deepEqual(body, {
    executionId: execution.id,
    businessId: A,
    workflowKey: "echo",
    attempt: 1,
    callbackUrl: config.callbackUrl,
    input: { message: "ping" },
  });
  assert.ok(
    !request.body.includes(config.signingSecret) && !request.body.includes(config.callbackSecret),
  );
  const row = await statusOf(execution.id);
  assert.equal(row.status, "triggered");
  assert.equal(row.n8n_execution_id, "4242");
  // Already triggered: a second dispatch sends nothing.
  assert.equal(await dispatchDueExecutions(pool, new N8nClient(config)), 0);
});

test("callbacks: bad signature, stale, unknown, mismatch, success and replay", async () => {
  const execution = await startWorkflow(pool, { businessId: A, workflowKey: "echo", input: {} });
  await dispatchDueExecutions(pool, new N8nClient(config));
  const ok = {
    executionId: execution.id,
    businessId: A,
    status: "succeeded",
    output: { echo: {} },
  };

  assert.equal(
    (await callback(ok, { secret: config.signingSecret })).status,
    401,
    "trigger secret must not sign callbacks",
  );
  assert.equal((await callback(ok, { tamper: true })).status, 401, "tampered body");
  assert.equal(
    (await callback(ok, { timestamp: Math.floor(Date.now() / 1000) - 600 })).status,
    401,
    "stale timestamp",
  );
  assert.deepEqual(await callback({ ...ok, executionId: "99999999-9999-4999-8999-999999999999" }), {
    status: 404,
    body: { result: "unknown_execution" },
  });
  assert.deepEqual(await callback({ ...ok, businessId: B }), {
    status: 409,
    body: { result: "business_mismatch" },
  });
  assert.equal(
    (await statusOf(execution.id)).status,
    "triggered",
    "rejected callbacks change nothing",
  );

  assert.deepEqual(await callback(ok), { status: 200, body: { result: "recorded" } });
  const row = await statusOf(execution.id);
  assert.equal(row.status, "succeeded");
  assert.deepEqual(row.response, { echo: {} });

  // Replay, even with a different outcome, is acknowledged and ignored.
  assert.deepEqual(await callback({ ...ok, status: "failed", error: "late" }), {
    status: 200,
    body: { result: "ignored_terminal" },
  });
  assert.equal((await statusOf(execution.id)).status, "succeeded");

  const audit = await pool.query(
    `select action, actor_type from public.audit_events where target_id = $1 order by id`,
    [execution.id],
  );
  assert.deepEqual(
    audit.rows.map((r) => `${r.actor_type}:${r.action}`),
    ["n8n:workflow.callback_rejected", "n8n:workflow.succeeded"],
  );
});

test("unreachable or failing n8n: 5xx retries with backoff, 4xx fails at once", async () => {
  n8nStatus = 503;
  const retried = await startWorkflow(pool, {
    businessId: A,
    workflowKey: "send_email",
    input: { to: "x@y.test" },
  });
  await dispatchDueExecutions(pool, new N8nClient(config));
  let row = await statusOf(retried.id);
  assert.equal(row.status, "pending");
  assert.equal(row.attempt, 1);
  assert.ok(row.next_attempt_at.getTime() > Date.now() + 10_000, "backoff before the next attempt");
  assert.match(row.error ?? "", /n8n answered 503/);

  n8nStatus = 404;
  const missing = await startWorkflow(pool, {
    businessId: A,
    workflowKey: "send_email",
    input: { to: "x@y.test" },
  });
  await pool.query(
    "update public.workflow_executions set next_attempt_at = now() + interval '1 hour' where id = $1",
    [retried.id],
  );
  await dispatchDueExecutions(pool, new N8nClient(config));
  row = await statusOf(missing.id);
  assert.equal(row.status, "failed");
  assert.deepEqual(
    finished.map((e) => [e.id, e.status]),
    [[missing.id, "failed"]],
    "completion hook ran for the failed send",
  );
});

test("timeouts: safe workflows are retried, sends are not", async () => {
  const echo = await startWorkflow(pool, { businessId: A, workflowKey: "echo", input: {} });
  const send = await startWorkflow(pool, { businessId: A, workflowKey: "send_email", input: {} });
  await pool.query(
    "update public.workflow_executions set next_attempt_at = now() + interval '1 hour' where status = 'pending' and id not in ($1, $2)",
    [echo.id, send.id],
  );
  await dispatchDueExecutions(pool, new N8nClient(config));
  await pool.query(
    "update public.workflow_executions set deadline_at = now() - interval '1 second' where id in ($1, $2)",
    [echo.id, send.id],
  );
  assert.equal(await sweepTimedOutExecutions(pool), 2);
  assert.equal((await statusOf(echo.id)).status, "pending");
  assert.equal((await statusOf(send.id)).status, "timed_out");
  assert.deepEqual(
    finished.map((e) => [e.id, e.status]),
    [[send.id, "timed_out"]],
  );
});

test("test endpoints: owners only, and the test email goes to the caller alone", async () => {
  const post = (user: string, path: string, body: unknown = {}) =>
    fetch(`${apiBase}/api/engine/integrations${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-test-user": user },
      body: JSON.stringify(body),
    });
  assert.equal((await post(MEMBER, "/n8n/test")).status, 403);
  assert.equal(
    (await post(OWNER, "/n8n/test-email", { to: "someone@else.test" })).status,
    400,
    "no recipient field",
  );

  const response = await post(OWNER, "/n8n/test-email");
  assert.equal(response.status, 202);
  const { execution } = (await response.json()) as { execution: { id: string } };
  const row = await statusOf(execution.id);
  assert.equal(row.workflow_key, "send_email");
  assert.equal(row.business_id, A);
  assert.equal(row.input.to, "owner@camluk.test");
  assert.equal(row.input.from, "Camluk <hello@outreach.camluk.test>");

  const status = await fetch(`${apiBase}/api/engine/integrations/n8n`, {
    headers: { "x-test-user": MEMBER },
  });
  const body = (await status.json()) as {
    configured: boolean;
    workflows: unknown[];
    executions: Array<{ id: string }>;
  };
  assert.equal(body.configured, true);
  assert.equal(body.workflows.length, 2);
  assert.ok(body.executions.some((e) => e.id === execution.id));
});

test("a failing housekeeping job logs once, not on every tick", async () => {
  const { EngineWorker } = await import("../../src/engine/queue/worker.js");
  const { DemoModelProvider } = await import("../../src/engine/models/fake.js");
  const { testToolRegistry } = await import("./harness.js");
  const logs: string[] = [];
  const worker = new EngineWorker({
    db: pool,
    provider: new DemoModelProvider(),
    registry: testToolRegistry(pool),
    periodic: [{ name: "broken", run: async () => Promise.reject(new Error("table missing")) }],
    log: (message, details) => logs.push(`${message}:${String(details?.error ?? "")}`),
  });
  await worker.tick();
  await worker.tick();
  await worker.tick();
  assert.deepEqual(logs, ["periodic job failed:table missing"]);
});
