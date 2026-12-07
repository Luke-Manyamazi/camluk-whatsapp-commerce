import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type pg from "pg";
import { EngineError } from "../../src/engine/db.js";
import { decideApproval } from "../../src/engine/governance/approvals.js";
import { applyCampaignDecision, assembleAudience } from "../../src/engine/growth/campaigns.js";
import {
  campaignPropose,
  pitchesDraft,
  prospectsMatchOffer,
  prospectsScore,
} from "../../src/engine/tools/growth.js";
import { prospectsList } from "../../src/engine/tools/research.js";
import type { ExecutionContext } from "../../src/engine/tools/types.js";
import {
  createMigratedDatabase,
  dropDatabase,
  poolFor,
  seedResearchedProspect,
} from "./harness.js";

const DB = "camluk_growth_test";
const A = "f0f0f0f0-0000-4000-8000-00000000000a";
const B = "f0f0f0f0-0000-4000-8000-00000000000b";
const OWNER = "00000000-3333-4333-8333-000000000001";
let admin: pg.Client;
let pool: pg.Pool;
let context: ExecutionContext;
let serviceA: string;
let serviceB: string;
let retiredService: string;

const goodBody =
  "Hello team, I noticed on your website that customers call or WhatsApp you to place orders. We help businesses capture those orders in one simple system. Would a short call next week be useful?";

async function rejects(promise: Promise<unknown>, code: string) {
  await assert.rejects(
    promise,
    (error: unknown) => error instanceof EngineError && error.code === code,
  );
}

async function qualified(name: string) {
  const seeded = await seedResearchedProspect(pool, A, context.objectiveId, name);
  const scored = (await prospectsScore.run(context, {
    prospectId: seeded.prospectId,
    fit: { industry: "yes", size: "yes", region: "yes" },
    needSignals: [
      {
        signal: "orders_or_enquiries_via_whatsapp_or_phone",
        strength: "strong",
        evidenceId: seeded.evidenceId,
        note: "Orders by WhatsApp.",
      },
    ],
  })) as { status: string };
  assert.equal(scored.status, "qualified");
  return seeded;
}

async function pitch(seeded: { prospectId: string; evidenceId: string; contactId: string }) {
  const result = (await pitchesDraft.run(context, {
    prospectId: seeded.prospectId,
    serviceId: serviceA,
    contactId: seeded.contactId,
    subject: "Orders on WhatsApp",
    body: goodBody,
    evidenceIds: [seeded.evidenceId],
  })) as { saved: boolean };
  assert.equal(result.saved, true);
}

before(async () => {
  admin = await createMigratedDatabase(DB);
  pool = poolFor(DB);
  await admin.query(`insert into auth.users (id) values ($1)`, [OWNER]);
  await admin.query(
    `insert into public.businesses (id, name, slug) values ($1, 'A', 'g-a'), ($2, 'B', 'g-b')`,
    [A, B],
  );
  const services = await admin.query<{ id: string }>(
    `insert into public.services (business_id, name, category, active) values
       ($1, 'WhatsApp Commerce', 'whatsapp-commerce', true),
       ($2, 'Other', 'general', true),
       ($1, 'Retired', 'general', false)
     returning id`,
    [A, B],
  );
  [serviceA, serviceB, retiredService] = services.rows.map((row) => row.id);
  const objective = await admin.query<{ id: string }>(
    `insert into public.objectives (business_id, text) values ($1, 'Growth test') returning id`,
    [A],
  );
  const task = await admin.query<{ id: string }>(
    `insert into public.agent_tasks (business_id, objective_id, agent_key, title, idempotency_key)
     values ($1, $2, 'qualifier', 't', 't') returning id`,
    [A, objective.rows[0].id],
  );
  context = {
    db: pool,
    businessId: A,
    objectiveId: objective.rows[0].id,
    taskId: task.rows[0].id,
    agentKey: "outreach_manager",
  };
});

after(async () => {
  await pool?.end();
  if (admin) await dropDatabase(admin, DB);
});

test("scores must cite this prospect's evidence; invented signals are refused with the valid names", async () => {
  const one = await seedResearchedProspect(pool, A, context.objectiveId, "Score One");
  const two = await seedResearchedProspect(pool, A, context.objectiveId, "Score Two");
  await rejects(
    prospectsScore.run(context, {
      prospectId: one.prospectId,
      fit: { industry: "yes", size: "yes", region: "yes" },
      needSignals: [
        {
          signal: "no_or_outdated_website",
          strength: "strong",
          evidenceId: two.evidenceId,
          note: "x",
        },
      ],
    }),
    "invalid",
  );
  await assert.rejects(
    prospectsScore.run(context, {
      prospectId: one.prospectId,
      fit: { industry: "yes", size: "yes", region: "yes" },
      needSignals: [
        { signal: "made_up_signal", strength: "strong", evidenceId: one.evidenceId, note: "x" },
      ],
    }),
    (error: unknown) =>
      error instanceof EngineError &&
      error.code === "invalid" &&
      /made_up_signal/.test(error.message) &&
      /orders_or_enquiries_via_whatsapp_or_phone/.test(error.message),
  );
  // Nothing was recorded for the refused call.
  const { rows } = await pool.query(
    "select count(*)::int as n from public.prospect_scores where prospect_company_id = $1",
    [one.prospectId],
  );
  assert.equal(rows[0].n, 0);
  const result = (await prospectsScore.run(context, {
    prospectId: one.prospectId,
    fit: { industry: "yes", size: "yes", region: "yes" },
    needSignals: [
      {
        signal: "orders_or_enquiries_via_whatsapp_or_phone",
        strength: "strong",
        evidenceId: one.evidenceId,
        note: "Orders on WhatsApp.",
      },
    ],
  })) as { score: number; components: { need: number } };
  assert.ok(result.components.need > 0);
});

test("prospects.list includes the ideal customer profile used for scoring", async () => {
  const listed = (await prospectsList.run(context, {})) as {
    prospects: unknown[];
    idealCustomer: { needSignals: string[]; qualifyThreshold: number };
  };
  assert.ok(listed.idealCustomer.needSignals.includes("orders_or_enquiries_via_whatsapp_or_phone"));
  assert.equal(typeof listed.idealCustomer.qualifyThreshold, "number");
});

test("offers must be the business's own active services", async () => {
  const seeded = await qualified("Match Co");
  const attempt = (serviceId: string) =>
    prospectsMatchOffer.run(context, {
      prospectId: seeded.prospectId,
      serviceId,
      fitScore: 80,
      rationale: "Takes orders on WhatsApp.",
      evidenceIds: [seeded.evidenceId],
    });
  await rejects(attempt(serviceB), "invalid");
  await rejects(attempt(retiredService), "invalid");
  assert.deepEqual(await attempt(serviceA), { matched: true, service: "WhatsApp Commerce" });
});

test("pitches: only for qualified prospects, rule-checked, cited and versioned", async () => {
  const unqualified = await seedResearchedProspect(
    pool,
    A,
    context.objectiveId,
    "Not Qualified Co",
  );
  await rejects(
    pitchesDraft.run(context, {
      prospectId: unqualified.prospectId,
      serviceId: serviceA,
      subject: "Hello",
      body: goodBody,
      evidenceIds: [unqualified.evidenceId],
    }),
    "invalid",
  );
  const seeded = await qualified("Pitch Co");
  const bad = (await pitchesDraft.run(context, {
    prospectId: seeded.prospectId,
    serviceId: serviceA,
    subject: "Special offer for [Company]",
    body: `${goodBody} Only $10 a month at https://camluk.co.za`,
    evidenceIds: [seeded.evidenceId],
  })) as { saved: boolean; problems: Array<{ rule: string }> };
  assert.equal(bad.saved, false);
  assert.deepEqual(bad.problems.map((problem) => problem.rule).sort(), [
    "link",
    "placeholder",
    "price",
  ]);
  await pitch(seeded);
  await pitch(seeded);
  const drafts = await pool.query<{ version: number; status: string }>(
    `select version, status from public.pitch_drafts where prospect_company_id = $1 order by version`,
    [seeded.prospectId],
  );
  assert.deepEqual(drafts.rows, [
    { version: 1, status: "superseded" },
    { version: 2, status: "draft" },
  ]);
});

test("the audience excludes suppressed emails and domains and unpitched prospects", async () => {
  const keep = await qualified("Keep Co");
  await pitch(keep);
  const emailBlocked = await qualified("Email Blocked Co");
  await pitch(emailBlocked);
  const domainBlocked = await qualified("Domain Blocked Co");
  await pitch(domainBlocked);
  await qualified("No Pitch Co");
  await pool.query(
    `insert into public.suppression_entries (business_id, type, value_normalized, reason) values
       ($1, 'email', 'info@email-blocked-co.co.zw', 'opt_out'),
       ($1, 'domain', 'domain-blocked-co.co.zw', 'manual')`,
    [A],
  );
  const audience = await assembleAudience(pool, A, context.objectiveId);
  const companies = audience.map((recipient) => recipient.company);
  assert.ok(companies.includes("Keep Co"));
  assert.ok(!companies.includes("Email Blocked Co"));
  assert.ok(!companies.includes("Domain Blocked Co"));
  assert.ok(!companies.includes("No Pitch Co"));
});

test("a proposed campaign is bound to its approval; approving or rejecting updates it", async () => {
  const result = (await campaignPropose.run(context, {
    name: "Harare WhatsApp ordering",
    summary: "Businesses that take orders on WhatsApp.",
    dailySendLimit: 50,
  })) as { proposed: boolean; campaignId: string; approvalId: string; recipients: number };
  assert.equal(result.proposed, true);
  const campaign = await pool.query<{
    status: string;
    daily_send_limit: number;
    total_send_limit: number;
  }>(
    `select status, daily_send_limit, total_send_limit from public.prospect_campaigns where id = $1`,
    [result.campaignId],
  );
  assert.equal(campaign.rows[0].status, "proposed");
  assert.equal(campaign.rows[0].total_send_limit, result.recipients);
  assert.ok(campaign.rows[0].daily_send_limit <= result.recipients);

  const decided = await decideApproval(pool, {
    businessId: A,
    approvalId: result.approvalId,
    userId: OWNER,
    userRole: "owner",
    decision: "approved",
  });
  await applyCampaignDecision(pool, decided);
  const after = await pool.query<{ status: string; approved_payload_hash: string }>(
    `select status, approved_payload_hash from public.prospect_campaigns where id = $1`,
    [result.campaignId],
  );
  assert.equal(after.rows[0].status, "approved");
  assert.equal(after.rows[0].approved_payload_hash, decided.payload_hash);
  const drafts = await pool.query<{ status: string }>(
    `select distinct d.status from public.pitch_drafts d
       join public.campaign_prospects cp on cp.pitch_draft_id = d.id
      where cp.campaign_id = $1`,
    [result.campaignId],
  );
  assert.deepEqual(drafts.rows, [{ status: "approved" }]);

  // Nothing left to propose: the approved drafts are no longer drafts.
  assert.deepEqual(
    await campaignPropose.run(context, { name: "Again", summary: "Nothing new to send here." }),
    {
      proposed: false,
      reason:
        "No qualified prospect has both a pitch and a reachable, non-suppressed email address. Nothing to approve.",
    },
  );
});
