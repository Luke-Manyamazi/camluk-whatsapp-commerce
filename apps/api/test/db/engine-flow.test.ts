import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type pg from "pg";
import { EngineError } from "../../src/engine/db.js";
import {
  assertApprovedPayload,
  decideApproval,
  type ApprovalRequest,
} from "../../src/engine/governance/approvals.js";
import { DemoModelProvider } from "../../src/engine/models/fake.js";
import type { ModelProvider } from "../../src/engine/models/types.js";
import { applyApprovalToObjective, createObjective } from "../../src/engine/orchestrator.js";
import { EngineWorker } from "../../src/engine/queue/worker.js";
import {
  createMigratedDatabase,
  dropDatabase,
  poolFor,
  seedResearchedProspect,
} from "./harness.js";
import { testToolRegistry } from "./harness.js";

// End-to-end Milestone 1 flow against a real database, using the deterministic demo
// model: objective → plan → tasks → agents → tools → policy → approval → decision.

const DB = "camluk_engine_flow_test";
let admin: pg.Client;
let pool: pg.Pool;
const ids = {
  a: "aaaaaaaa-0000-4000-8000-000000000001",
  b: "bbbbbbbb-0000-4000-8000-000000000002",
  owner: "00000000-0000-4000-8000-0000000000a1",
  adminA: "00000000-0000-4000-8000-0000000000a2",
  member: "00000000-0000-4000-8000-0000000000a3",
  adminB: "00000000-0000-4000-8000-0000000000b1",
};

function worker(provider: ModelProvider = new DemoModelProvider()) {
  return new EngineWorker({
    db: pool,
    provider,
    registry: testToolRegistry(pool),
    workerId: "test-worker",
    log: () => undefined,
  });
}

async function objectiveStatus(id: string): Promise<string> {
  const { rows } = await pool.query("select status from public.objectives where id = $1", [id]);
  return rows[0].status;
}

async function pendingApproval(objectiveId: string): Promise<ApprovalRequest> {
  const { rows } = await pool.query<ApprovalRequest>(
    "select * from public.approval_requests where objective_id = $1 and status = 'pending'",
    [objectiveId],
  );
  assert.equal(rows.length, 1, "expected exactly one pending approval");
  return rows[0];
}

before(async () => {
  admin = await createMigratedDatabase(DB);
  pool = poolFor(DB);
  await admin.query(
    `insert into auth.users (id, email) values
       ($1, 'owner@a.test'), ($2, 'admin@a.test'), ($3, 'member@a.test'), ($4, 'admin@b.test')`,
    [ids.owner, ids.adminA, ids.member, ids.adminB],
  );
  await admin.query(
    `insert into public.businesses (id, name, slug) values ($1, 'Camluk', 'camluk-flow'), ($2, 'Other', 'other-flow')`,
    [ids.a, ids.b],
  );
  await admin.query(
    `insert into public.services (business_id, name, category, active) values
       ($1, 'AI & Automation', 'ai-automation', true),
       ($1, 'Business Software', 'business-software', true),
       ($1, 'Retired offering', 'general', false),
       ($2, 'Other business service', 'general', true)`,
    [ids.a, ids.b],
  );
});

after(async () => {
  await pool?.end();
  if (admin) await dropDatabase(admin, DB);
});

describe("objective to approval", () => {
  let objectiveId: string;
  let approval: ApprovalRequest;

  test("an objective runs research, qualify, match, pitch and propose to a campaign approval", async () => {
    const created = await createObjective(pool, {
      businessId: ids.a,
      userId: ids.owner,
      text: "Find businesses in Zimbabwe that may need Camluk's AI automation services.",
    });
    objectiveId = created.objective.id;
    assert.deepEqual(Object.keys(created.taskIds), [
      "research",
      "qualify",
      "match",
      "pitch",
      "propose",
    ]);
    await seedResearchedProspect(pool, ids.a, objectiveId);

    const processed = await worker().runUntilIdle();
    assert.equal(processed, 5);

    const { rows } = await pool.query<{ agent_key: string; status: string }>(
      "select agent_key, status from public.agent_tasks where objective_id = $1 order by created_at",
      [objectiveId],
    );
    assert.deepEqual(rows, [
      { agent_key: "market_researcher", status: "succeeded" },
      { agent_key: "qualifier", status: "succeeded" },
      { agent_key: "solution_matcher", status: "succeeded" },
      { agent_key: "copywriter", status: "succeeded" },
      { agent_key: "outreach_manager", status: "succeeded" },
    ]);
    assert.equal(await objectiveStatus(objectiveId), "awaiting_approval");
    approval = await pendingApproval(objectiveId);
    assert.equal(approval.action_type, "campaign_launch");
    assert.equal(approval.required_role, "admin");
    assert.equal(approval.requested_by_agent, "outreach_manager");
    const payload = approval.payload as { recipients: Array<{ company: string; email: string }> };
    assert.deepEqual(
      payload.recipients.map((recipient) => [recipient.company, recipient.email]),
      [["Acme Hardware", "info@acme-hardware.co.zw"]],
    );
  });

  test("agents only see their own business's data", async () => {
    const { rows } = await pool.query<{
      payload: { output?: { services?: Array<{ name: string }> } };
    }>(
      `select e.payload from public.agent_task_events e
         join public.agent_tasks t on t.business_id = e.business_id and t.id = e.task_id
        where t.objective_id = $1 and e.type = 'tool_result'
          and e.payload->>'tool' = 'services.list'`,
      [objectiveId],
    );
    assert.ok(rows.length >= 1);
    for (const row of rows) {
      assert.deepEqual(
        row.payload.output?.services?.map((service) => service.name),
        ["AI & Automation", "Business Software"],
      );
    }
  });

  test("every step is on the task timeline", async () => {
    const { rows } = await pool.query<{ type: string }>(
      `select distinct e.type from public.agent_task_events e
         join public.agent_tasks t on t.business_id = e.business_id and t.id = e.task_id
        where t.objective_id = $1`,
      [objectiveId],
    );
    const types = rows.map((row) => row.type).sort();
    for (const type of [
      "model_call",
      "policy_decision",
      "status_change",
      "tool_call",
      "tool_result",
    ]) {
      assert.ok(types.includes(type), `missing ${type} events`);
    }
  });

  test("members cannot decide; another business cannot see the request", async () => {
    await assert.rejects(
      decideApproval(pool, {
        businessId: ids.a,
        approvalId: approval.id,
        userId: ids.member,
        userRole: "member",
        decision: "approved",
      }),
      (error: unknown) => error instanceof EngineError && error.code === "forbidden",
    );
    await assert.rejects(
      decideApproval(pool, {
        businessId: ids.b,
        approvalId: approval.id,
        userId: ids.adminB,
        userRole: "admin",
        decision: "approved",
      }),
      (error: unknown) => error instanceof EngineError && error.code === "not_found",
    );
  });

  test("an owner approves; the objective completes and the decision is audited", async () => {
    const decided = await decideApproval(pool, {
      businessId: ids.a,
      approvalId: approval.id,
      userId: ids.owner,
      userRole: "owner",
      decision: "approved",
      note: "Looks good",
    });
    await applyApprovalToObjective(pool, decided);
    assert.equal(decided.status, "approved");
    assert.equal(decided.decided_by, ids.owner);
    assert.equal(await objectiveStatus(objectiveId), "completed");

    const { rows } = await pool.query<{ action: string; actor_type: string }>(
      "select action, actor_type from public.audit_events where objective_id = $1 order by id",
      [objectiveId],
    );
    assert.deepEqual(
      rows.map((row) => `${row.actor_type}:${row.action}`),
      [
        "user:objective.created",
        "agent:approval.requested",
        "system:objective.awaiting_approval",
        "user:approval.approved",
        "system:campaign.approved",
        "system:objective.completed",
      ],
    );
  });

  test("a decided request cannot be decided again", async () => {
    await assert.rejects(
      decideApproval(pool, {
        businessId: ids.a,
        approvalId: approval.id,
        userId: ids.adminA,
        userRole: "admin",
        decision: "rejected",
      }),
      (error: unknown) => error instanceof EngineError && error.code === "conflict",
    );
  });

  test("executors accept only the exact approved content", async () => {
    const { rows } = await pool.query<{ payload: unknown }>(
      "select payload from public.approval_requests where id = $1",
      [approval.id],
    );
    await assertApprovedPayload(pool, ids.a, approval.id, rows[0].payload);
    await assert.rejects(
      assertApprovedPayload(pool, ids.a, approval.id, {
        ...(rows[0].payload as Record<string, unknown>),
        dailySendLimit: 5000,
      }),
      (error: unknown) => error instanceof EngineError && error.code === "approval_mismatch",
    );
  });
});

test("a rejected proposal cancels the objective", async () => {
  const { objective } = await createObjective(pool, {
    businessId: ids.a,
    userId: ids.owner,
    text: "Second objective",
  });
  await seedResearchedProspect(pool, ids.a, objective.id, "Second Prospect");
  await worker().runUntilIdle();
  const decided = await decideApproval(pool, {
    businessId: ids.a,
    approvalId: (await pendingApproval(objective.id)).id,
    userId: ids.adminA,
    userRole: "admin",
    decision: "rejected",
    note: "Not now",
  });
  await applyApprovalToObjective(pool, decided);
  assert.equal(await objectiveStatus(objective.id), "cancelled");
});

test("an agent disabled for a business fails its task, and later steps are cancelled", async () => {
  await admin.query(
    `insert into public.business_agent_configs (business_id, agent_definition_id, template_version, enabled)
     select $1, id, version, false from public.agent_definitions where key = 'market_researcher'`,
    [ids.b],
  );
  const { objective } = await createObjective(pool, {
    businessId: ids.b,
    userId: ids.adminB,
    text: "Objective for a business that disabled research",
  });
  await worker().runUntilIdle();
  const { rows } = await pool.query<{ agent_key: string; status: string }>(
    "select agent_key, status from public.agent_tasks where objective_id = $1 order by created_at",
    [objective.id],
  );
  assert.deepEqual(rows, [
    { agent_key: "market_researcher", status: "failed" },
    { agent_key: "qualifier", status: "cancelled" },
    { agent_key: "solution_matcher", status: "cancelled" },
    { agent_key: "copywriter", status: "cancelled" },
    { agent_key: "outreach_manager", status: "cancelled" },
  ]);
  assert.equal(await objectiveStatus(objective.id), "failed");
});

test("a transient model failure is retried later instead of failing the objective", async () => {
  let calls = 0;
  const flaky: ModelProvider = {
    name: "flaky",
    async generate() {
      calls += 1;
      throw new Error("upstream timeout");
    },
  };
  const { objective } = await createObjective(pool, {
    businessId: ids.a,
    userId: ids.owner,
    text: "Objective during a provider outage",
  });
  await worker(flaky).runUntilIdle();
  const { rows } = await pool.query<{ status: string; attempts: number; delayed: boolean }>(
    `select status, attempts, run_after > now() as delayed from public.agent_tasks
      where objective_id = $1 and agent_key = 'market_researcher'`,
    [objective.id],
  );
  assert.equal(calls, 1);
  assert.deepEqual(rows[0], { status: "queued", attempts: 1, delayed: true });
  assert.equal(await objectiveStatus(objective.id), "running");
});
