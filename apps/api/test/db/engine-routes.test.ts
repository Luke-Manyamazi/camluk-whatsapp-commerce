import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express, { type NextFunction, type Response } from "express";
import type pg from "pg";
import type { AuthenticatedRequest, BusinessRole } from "../../src/middleware/auth.js";
import { createEngineRouter } from "../../src/routes/engine.js";
import { DemoModelProvider } from "../../src/engine/models/fake.js";
import { EngineWorker } from "../../src/engine/queue/worker.js";
import {
  createMigratedDatabase,
  dropDatabase,
  poolFor,
  seedResearchedProspect,
} from "./harness.js";
import { testToolRegistry } from "./harness.js";

// HTTP-level tenant isolation and role checks for /api/engine. Authentication is a test
// stand-in that sets req.auth exactly as requireAuth does after verifying membership.

const DB = "camluk_engine_routes_test";
let admin: pg.Client;
let pool: pg.Pool;
let server: Server;
let base: string;

const A = "aaaaaaaa-1111-4111-8111-000000000001";
const B = "bbbbbbbb-1111-4111-8111-000000000002";
const users = {
  ownerA: { id: "00000000-1111-4111-8111-0000000000a1", business: A, role: "owner" },
  memberA: { id: "00000000-1111-4111-8111-0000000000a2", business: A, role: "member" },
  adminB: { id: "00000000-1111-4111-8111-0000000000b1", business: B, role: "admin" },
} as const;
type User = (typeof users)[keyof typeof users];

function fakeAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const id = req.header("x-test-user");
  const user = Object.values(users).find((candidate) => candidate.id === id);
  if (!user) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }
  req.auth = { userId: user.id, businessId: user.business, role: user.role as BusinessRole };
  next();
}

async function call(user: User | null, method: string, path: string, body?: unknown) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(user ? { "x-test-user": user.id } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as Record<string, any> };
}

before(async () => {
  admin = await createMigratedDatabase(DB);
  pool = poolFor(DB);
  await admin.query(`insert into auth.users (id) values ($1), ($2), ($3)`, [
    users.ownerA.id,
    users.memberA.id,
    users.adminB.id,
  ]);
  await admin.query(
    `insert into public.businesses (id, name, slug) values ($1, 'A', 'routes-a'), ($2, 'B', 'routes-b')`,
    [A, B],
  );
  await admin.query(
    `insert into public.services (business_id, name, category) values ($1, 'Business Software', 'business-software')`,
    [A],
  );
  const app = express();
  app.use(express.json());
  app.use(
    "/api/engine",
    createEngineRouter({ getDb: () => pool, authenticate: fakeAuth as never }),
  );
  const notConfigured = express();
  notConfigured.use(express.json());
  app.use(
    "/unconfigured",
    createEngineRouter({
      getDb: () => {
        throw new Error("DATABASE_URL is not configured (required by the AI engine)");
      },
      authenticate: fakeAuth as never,
    }),
  );
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  await pool?.end();
  if (admin) await dropDatabase(admin, DB);
});

test("every engine route requires authentication", async () => {
  for (const [method, path] of [
    ["GET", "/api/engine/agents"],
    ["GET", "/api/engine/objectives"],
    ["POST", "/api/engine/objectives"],
    ["GET", "/api/engine/approvals"],
  ]) {
    assert.equal((await call(null, method, path, method === "POST" ? {} : undefined)).status, 401);
  }
});

test("the engine reports 503 when it is not configured on the server", async () => {
  assert.equal((await call(users.ownerA, "GET", "/unconfigured/objectives")).status, 503);
});

describe("objectives and approvals across two businesses", () => {
  let objectiveId: string;
  let approvalId: string;

  test("objective text is validated and the business cannot be chosen by the client", async () => {
    assert.equal(
      (await call(users.memberA, "POST", "/api/engine/objectives", { text: "short" })).status,
      400,
    );
    const smuggled = await call(users.memberA, "POST", "/api/engine/objectives", {
      text: "Find prospects for our services in Harare",
      businessId: B,
    });
    assert.equal(smuggled.status, 400);
  });

  test("a member can submit an objective; the worker runs it to an approval", async () => {
    const created = await call(users.memberA, "POST", "/api/engine/objectives", {
      text: "Find businesses in Zimbabwe that may need AI automation.",
    });
    assert.equal(created.status, 201);
    objectiveId = created.body.objective.id;
    assert.equal(created.body.objective.business_id, A);
    await seedResearchedProspect(pool, A, objectiveId);

    await new EngineWorker({
      db: pool,
      provider: new DemoModelProvider(),
      registry: testToolRegistry(pool),
      log: () => undefined,
    }).runUntilIdle();

    const detail = await call(users.memberA, "GET", `/api/engine/objectives/${objectiveId}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.objective.status, "awaiting_approval");
    assert.equal(detail.body.tasks.length, 5);
    approvalId = detail.body.approvals[0].id;
  });

  test("another business sees none of it", async () => {
    const list = await call(users.adminB, "GET", "/api/engine/objectives");
    assert.deepEqual(list.body.objectives, []);
    assert.equal(
      (await call(users.adminB, "GET", `/api/engine/objectives/${objectiveId}`)).status,
      404,
    );
    const pending = await call(users.adminB, "GET", "/api/engine/approvals");
    assert.deepEqual(pending.body.approvals, []);
    const { rows } = await pool.query("select id from public.agent_tasks where objective_id = $1", [
      objectiveId,
    ]);
    const events = await call(users.adminB, "GET", `/api/engine/tasks/${rows[0].id}/events`);
    assert.deepEqual(events.body.events, []);
    const decision = await call(
      users.adminB,
      "POST",
      `/api/engine/approvals/${approvalId}/decision`,
      {
        decision: "approved",
      },
    );
    assert.equal(decision.status, 404);
  });

  test("the owning business sees the task timeline", async () => {
    const { rows } = await pool.query("select id from public.agent_tasks where objective_id = $1", [
      objectiveId,
    ]);
    const events = await call(users.memberA, "GET", `/api/engine/tasks/${rows[0].id}/events`);
    assert.ok(events.body.events.length > 0);
  });

  test("members cannot approve; the owner can, and the objective completes", async () => {
    const byMember = await call(
      users.memberA,
      "POST",
      `/api/engine/approvals/${approvalId}/decision`,
      {
        decision: "approved",
      },
    );
    assert.equal(byMember.status, 403);
    const byOwner = await call(
      users.ownerA,
      "POST",
      `/api/engine/approvals/${approvalId}/decision`,
      {
        decision: "approved",
        note: "Go",
      },
    );
    assert.equal(byOwner.status, 200);
    const again = await call(users.ownerA, "POST", `/api/engine/approvals/${approvalId}/decision`, {
      decision: "rejected",
    });
    assert.equal(again.status, 409);
    const detail = await call(users.memberA, "GET", `/api/engine/objectives/${objectiveId}`);
    assert.equal(detail.body.objective.status, "completed");
  });

  test("malformed IDs are treated as not found", async () => {
    assert.equal(
      (await call(users.ownerA, "GET", "/api/engine/objectives/not-a-uuid")).status,
      404,
    );
  });
});

test("agents: members can view but not configure; changes are versioned and prompts stay server-side", async () => {
  const list = await call(users.memberA, "GET", "/api/engine/agents");
  assert.equal(list.status, 200);
  assert.equal(list.body.agents.length, 8);
  assert.ok(list.body.agents.every((agent: Record<string, unknown>) => !("systemPrompt" in agent)));

  assert.equal(
    (await call(users.memberA, "PATCH", "/api/engine/agents/copywriter", { enabled: false }))
      .status,
    403,
  );
  const first = await call(users.ownerA, "PATCH", "/api/engine/agents/copywriter", {
    instructionsAddendum: "Write in a warm, plain tone.",
  });
  const second = await call(users.ownerA, "PATCH", "/api/engine/agents/copywriter", {
    enabled: false,
  });
  assert.equal(first.body.config.config_version, 1);
  assert.equal(second.body.config.config_version, 2);
  assert.equal(second.body.config.enabled, false);
  assert.equal(
    (await call(users.ownerA, "PATCH", "/api/engine/agents/not_an_agent", { enabled: true }))
      .status,
    404,
  );
  const audit = await pool.query(
    "select count(*)::int as n from public.audit_events where action = 'agent.configured' and business_id = $1",
    [A],
  );
  assert.equal(audit.rows[0].n, 2);
});

test("prospects and evidence are scoped to the business; only managers manage the crawl blocklist", async () => {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.prospect_companies (business_id, name, normalized_name, primary_domain, source)
     values ($1, 'Acme', 'acme', 'acme.co.zw', 'manual') returning id`,
    [A],
  );
  const own = await call(users.memberA, "GET", `/api/engine/prospects/${rows[0].id}`);
  assert.equal(own.status, 200);
  assert.equal(own.body.prospect.name, "Acme");
  assert.equal(
    (await call(users.adminB, "GET", `/api/engine/prospects/${rows[0].id}`)).status,
    404,
  );
  assert.deepEqual((await call(users.adminB, "GET", "/api/engine/prospects")).body.prospects, []);

  assert.equal(
    (await call(users.memberA, "POST", "/api/engine/blocked-domains", { domain: "example.co.zw" }))
      .status,
    403,
  );
  assert.equal(
    (await call(users.ownerA, "POST", "/api/engine/blocked-domains", { domain: "not a domain" }))
      .status,
    400,
  );
  const blocked = await call(users.ownerA, "POST", "/api/engine/blocked-domains", {
    domain: "https://www.Example.co.zw/path",
    reason: "Asked not to be contacted",
  });
  assert.deepEqual([blocked.status, blocked.body.domain], [201, "example.co.zw"]);
  assert.deepEqual(
    (await call(users.adminB, "GET", "/api/engine/blocked-domains")).body.domains,
    [],
  );
  // Another business's admin cannot see or remove this business's entries.
  assert.equal(
    (await call(users.adminB, "DELETE", "/api/engine/blocked-domains/example.co.zw")).status,
    404,
  );
  const removed = await fetch(`${base}/api/engine/blocked-domains/example.co.zw`, {
    method: "DELETE",
    headers: { "x-test-user": users.ownerA.id },
  });
  assert.equal(removed.status, 204);
});

test("growth profile: default until saved; validated; managers only; per business", async () => {
  const initial = await call(users.memberA, "GET", "/api/engine/growth-profile");
  assert.equal(initial.status, 200);
  assert.equal(initial.body.isDefault, true);
  const profile = initial.body.profile;

  const updated = {
    ...profile,
    icp: { ...profile.icp, industries: ["schools", "healthcare"] },
    qualifyThreshold: 70,
  };
  assert.equal(
    (await call(users.memberA, "PUT", "/api/engine/growth-profile", updated)).status,
    403,
  );
  const badWeights = { ...updated, weights: { fit: 0.5, need: 0.5, reach: 0.5 } };
  assert.equal(
    (await call(users.ownerA, "PUT", "/api/engine/growth-profile", badWeights)).status,
    400,
  );
  const saved = await call(users.ownerA, "PUT", "/api/engine/growth-profile", updated);
  assert.equal(saved.status, 200);

  const reread = await call(users.memberA, "GET", "/api/engine/growth-profile");
  assert.equal(reread.body.isDefault, false);
  assert.deepEqual(reread.body.profile.icp.industries, ["schools", "healthcare"]);
  assert.equal(reread.body.profile.qualifyThreshold, 70);
  // Another business still sees the default.
  const other = await call(users.adminB, "GET", "/api/engine/growth-profile");
  assert.equal(other.body.isDefault, true);
});
