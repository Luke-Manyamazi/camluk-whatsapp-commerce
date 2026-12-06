import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import express, { type NextFunction, type Response } from "express";
import type pg from "pg";
import type { AuthenticatedRequest, BusinessRole } from "../../src/middleware/auth.js";
import { decideApproval } from "../../src/engine/governance/approvals.js";
import { applyApprovalToObjective } from "../../src/engine/orchestrator.js";
import type { N8nConfig } from "../../src/engine/integrations/n8n/client.js";
import { signPayload } from "../../src/engine/integrations/n8n/signing.js";
import { registerOutreachHooks } from "../../src/engine/outreach/hooks.js";
import { dispatchOutreach, type OutreachSenderOptions } from "../../src/engine/outreach/sender.js";
import type { ReplyClassifier } from "../../src/engine/outreach/classify.js";
import { campaignPropose, pitchesDraft, prospectsScore } from "../../src/engine/tools/growth.js";
import type { ExecutionContext } from "../../src/engine/tools/types.js";
import { createN8nCallbackRouter } from "../../src/routes/integrations.js";
import {
  createOutreachSettingsRouter,
  createUnsubscribeRouter,
} from "../../src/routes/outreach.js";
import { createCampaignsRouter, createRepliesRouter } from "../../src/routes/campaigns.js";
import {
  createMigratedDatabase,
  dropDatabase,
  poolFor,
  seedResearchedProspect,
} from "./harness.js";

// Milestone 5 governance (doc 05 §5.9): nothing is sent without an approved campaign;
// content is re-checked against the approval at send time; suppressed recipients, the
// sending window and limits are enforced; opt-outs, bounces and replies are applied.

const DB = "camluk_outreach_test";
const A = "a5a5a5a5-0000-4000-8000-00000000000a";
const B = "b5b5b5b5-0000-4000-8000-00000000000b";
const OWNER = "00000000-5555-4555-8555-0000000000a1";
const ADMIN = "00000000-5555-4555-8555-0000000000a2";
const MEMBER = "00000000-5555-4555-8555-0000000000a3";

// Tuesday 8 December 2026, 10:00 in Harare (UTC+2).
const TUESDAY_10H = new Date("2026-12-08T08:00:00Z");
const TUESDAY_18H = new Date("2026-12-08T16:00:00Z");
const SATURDAY_10H = new Date("2026-12-12T08:00:00Z");
const WEDNESDAY_10H = new Date("2026-12-09T08:00:00Z");

const BODY =
  "Hello team, I noticed on your website that customers call or WhatsApp you to place orders. We help businesses capture those orders in one simple system. Would a short call next week be useful?";

let admin: pg.Client;
let pool: pg.Pool;
let server: http.Server;
let base: string;
let serviceId: string;
let interestedClassifier: ReplyClassifier;
const config: N8nConfig = {
  webhookBaseUrl: "http://n8n.invalid",
  signingSecret: "t".repeat(40),
  callbackSecret: "c".repeat(40),
  callbackUrl: "http://unused/api/integrations/n8n/callback",
};

function sender(now: Date, overrides: Partial<OutreachSenderOptions> = {}): OutreachSenderOptions {
  return {
    globallyEnabled: true,
    n8nReady: true,
    from: "Camluk Technologies <hello@outreach.camluk.test>",
    replyTo: "hello@camluk.test",
    publicApiUrl: base,
    now: () => now,
    ...overrides,
  };
}

function fakeAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const id = req.header("x-test-user");
  const role = id === OWNER ? "owner" : id === ADMIN ? "admin" : id === MEMBER ? "member" : null;
  if (!role) return void res.status(401).json({});
  req.auth = { userId: id!, businessId: A, role: role as BusinessRole };
  next();
}

/** Builds an approved campaign of `count` qualified, pitched prospects for business A. */
async function approvedCampaign(label: string, count: number, dailySendLimit = 20) {
  const objective = await pool.query<{ id: string }>(
    `insert into public.objectives (business_id, text, status) values ($1, $2, 'running') returning id`,
    [A, `Outreach test ${label}`],
  );
  const task = await pool.query<{ id: string }>(
    `insert into public.agent_tasks (business_id, objective_id, agent_key, title, idempotency_key)
     values ($1, $2, 'outreach_manager', 't', $3) returning id`,
    [A, objective.rows[0].id, `outreach-${label}`],
  );
  const context: ExecutionContext = {
    db: pool,
    businessId: A,
    objectiveId: objective.rows[0].id,
    taskId: task.rows[0].id,
    agentKey: "outreach_manager",
  };
  for (let i = 0; i < count; i++) {
    const seeded = await seedResearchedProspect(pool, A, context.objectiveId, `${label} Co ${i}`);
    await prospectsScore.run(context, {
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
    });
    await pitchesDraft.run(context, {
      prospectId: seeded.prospectId,
      serviceId,
      contactId: seeded.contactId,
      subject: `Orders on WhatsApp (${i})`,
      body: BODY,
      evidenceIds: [seeded.evidenceId],
    });
  }
  const proposed = (await campaignPropose.run(context, {
    name: `Campaign ${label}`,
    summary: "Businesses that take orders on WhatsApp.",
    dailySendLimit,
  })) as { campaignId: string; approvalId: string };
  const decided = await decideApproval(pool, {
    businessId: A,
    approvalId: proposed.approvalId,
    userId: OWNER,
    userRole: "owner",
    decision: "approved",
  });
  await applyApprovalToObjective(pool, decided);
  return { campaignId: proposed.campaignId, objectiveId: context.objectiveId };
}

async function messages(campaignId: string) {
  const { rows } = await pool.query(
    `select m.*, e.input as send_input from public.outreach_messages m
       left join public.workflow_executions e on e.id = m.workflow_execution_id
      where m.campaign_id = $1 order by m.subject`,
    [campaignId],
  );
  return rows;
}

async function setSettings(values: Record<string, unknown>) {
  await pool.query(
    `insert into public.business_outreach_settings
       (business_id, enabled, test_mode, test_recipient, sender_name, postal_address)
     values ($1, $2, $3, $4, 'Camluk Technologies', '12 Example Road, Harare')
     on conflict (business_id) do update set enabled = excluded.enabled,
       test_mode = excluded.test_mode, test_recipient = excluded.test_recipient`,
    [A, values.enabled ?? true, values.testMode ?? false, values.testRecipient ?? null],
  );
}

async function signedPost(path: string, body: unknown) {
  const raw = JSON.stringify(body);
  const timestamp = Math.floor(Date.now() / 1000);
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-camluk-timestamp": String(timestamp),
      "x-camluk-signature": signPayload(config.callbackSecret, timestamp, raw),
    },
    body: raw,
  });
  return { status: response.status, body: (await response.json()) as Record<string, any> };
}

async function completeSend(message: { workflow_execution_id: string }, providerMessageId: string) {
  return signedPost("/api/integrations/n8n/callback", {
    executionId: message.workflow_execution_id,
    businessId: A,
    status: "succeeded",
    output: { provider: "resend", providerMessageId },
  });
}

before(async () => {
  admin = await createMigratedDatabase(DB);
  pool = poolFor(DB);
  await admin.query(
    `insert into auth.users (id, email) values ($1, 'owner@a.test'), ($2, 'admin@a.test'), ($3, 'member@a.test')`,
    [OWNER, ADMIN, MEMBER],
  );
  await admin.query(
    `insert into public.businesses (id, name, slug) values ($1, 'Camluk A', 'o-a'), ($2, 'B', 'o-b')`,
    [A, B],
  );
  const service = await admin.query<{ id: string }>(
    `insert into public.services (business_id, name, category) values ($1, 'WhatsApp Commerce', 'whatsapp-commerce') returning id`,
    [A],
  );
  serviceId = service.rows[0].id;
  registerOutreachHooks();
  interestedClassifier = { classify: async () => "interested" };

  const app = express();
  app.use(
    express.json({
      verify: (req: express.Request & { rawBody?: Buffer }, _res, buffer) => {
        req.rawBody = Buffer.from(buffer);
      },
    }),
  );
  app.use("/api/outreach", express.urlencoded({ extended: false }));
  app.use(
    "/api/integrations/n8n",
    createN8nCallbackRouter({
      getDb: () => pool,
      getConfig: () => config,
      classifier: () => interestedClassifier,
    }),
  );
  app.use("/api/outreach", createUnsubscribeRouter({ getDb: () => pool }));
  app.use(
    "/api/engine/outreach",
    createOutreachSettingsRouter({
      getDb: () => pool,
      authenticate: fakeAuth as never,
      serverStatus: () => ({ globallyEnabled: true, n8nReady: true, from: "x" }),
    }),
  );
  app.use(
    "/api/engine/campaigns",
    createCampaignsRouter({ getDb: () => pool, authenticate: fakeAuth as never }),
  );
  app.use(
    "/api/engine/replies",
    createRepliesRouter({ getDb: () => pool, authenticate: fakeAuth as never }),
  );
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  await pool?.end();
  if (admin) await dropDatabase(admin, DB);
});

test("approval schedules exactly the approved messages; nothing goes out while switched off", async () => {
  const { campaignId, objectiveId } = await approvedCampaign("sched", 2);
  const rows = await messages(campaignId);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((row) => [row.status, row.step, row.subject]),
    [
      ["scheduled", 0, "Orders on WhatsApp (0)"],
      ["scheduled", 0, "Orders on WhatsApp (1)"],
    ],
  );
  const campaign = await pool.query("select status from public.prospect_campaigns where id = $1", [
    campaignId,
  ]);
  assert.equal(campaign.rows[0].status, "active");
  const objective = await pool.query("select result_summary from public.objectives where id = $1", [
    objectiveId,
  ]);
  assert.match(objective.rows[0].result_summary, /Approved: 2 emails scheduled/);

  // Business has no settings (outreach off), then the global switch is off: nothing moves.
  assert.equal(await dispatchOutreach(pool, sender(TUESDAY_10H)), 0);
  await setSettings({ enabled: true, testMode: false });
  assert.equal(await dispatchOutreach(pool, sender(TUESDAY_10H, { globallyEnabled: false })), 0);
  assert.equal(await dispatchOutreach(pool, sender(TUESDAY_10H, { n8nReady: false })), 0);
  // Outside the sending window or days.
  assert.equal(await dispatchOutreach(pool, sender(TUESDAY_18H)), 0);
  assert.equal(await dispatchOutreach(pool, sender(SATURDAY_10H)), 0);
  assert.ok((await messages(campaignId)).every((row) => row.status === "scheduled"));
  await pool.query(
    "update public.outreach_messages set status = 'cancelled' where campaign_id = $1",
    [campaignId],
  );
});

test("live sends carry the approved text, sender identity and a working opt-out; daily limit holds", async () => {
  await setSettings({ enabled: true, testMode: false });
  const { campaignId } = await approvedCampaign("live", 3, 2);
  assert.equal(await dispatchOutreach(pool, sender(TUESDAY_10H)), 2, "daily limit of 2");
  assert.equal(await dispatchOutreach(pool, sender(TUESDAY_10H)), 0);
  assert.equal(await dispatchOutreach(pool, sender(WEDNESDAY_10H)), 1, "next day");

  const rows = await messages(campaignId);
  const first = rows[0];
  assert.equal(first.status, "sending");
  assert.equal(first.test_delivery, false);
  const input = first.send_input;
  assert.equal(input.to, first.to_email);
  assert.equal(input.subject, first.subject);
  assert.equal(input.from, "Camluk Technologies <hello@outreach.camluk.test>");
  assert.equal(input.replyTo, "hello@camluk.test");
  assert.ok(input.text.startsWith(BODY));
  assert.match(input.text, /Camluk Technologies · 12 Example Road, Harare/);
  const link = input.text.match(/(http\S+\/api\/outreach\/unsubscribe\?t=[A-Za-z0-9_-]+)/)![1];
  assert.equal(input.headers["List-Unsubscribe"], `<${link}>`);
  assert.equal(input.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");

  // n8n reports the send: message sent, prospect contacted.
  assert.equal((await completeSend(first, "re_first")).status, 200);
  const sent = (await messages(campaignId))[0];
  assert.equal(sent.status, "sent");
  assert.equal(sent.provider_message_id, "re_first");
  const stage = await pool.query("select stage from public.campaign_prospects where id = $1", [
    sent.campaign_prospect_id,
  ]);
  assert.equal(stage.rows[0].stage, "contacted");

  // Opening the link changes nothing; confirming unsubscribes, once.
  assert.equal((await fetch(link)).status, 200);
  assert.equal(
    (
      await pool.query("select 1 from public.suppression_entries where value_normalized = $1", [
        sent.to_email,
      ])
    ).rowCount,
    0,
  );
  const oneClick = await fetch(link, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "List-Unsubscribe=One-Click",
  });
  assert.equal(oneClick.status, 200);
  assert.match(await oneClick.text(), /You are unsubscribed/);
  assert.equal((await fetch(link, { method: "POST" })).status, 200, "repeat is harmless");
  const suppression = await pool.query(
    "select reason, source from public.suppression_entries where business_id = $1 and value_normalized = $2",
    [A, sent.to_email],
  );
  assert.deepEqual(suppression.rows, [{ reason: "opt_out", source: "unsubscribe_one_click" }]);
  const after = await pool.query("select stage from public.campaign_prospects where id = $1", [
    sent.campaign_prospect_id,
  ]);
  assert.equal(after.rows[0].stage, "opted_out");
  assert.equal(
    (await fetch(`${base}/api/outreach/unsubscribe?t=${"x".repeat(32)}`, { method: "POST" }))
      .status,
    404,
  );
});

test("send-time checks: changed content, a changed approval or suppression block the send", async () => {
  await setSettings({ enabled: true, testMode: false });
  const { campaignId } = await approvedCampaign("guard", 3);
  const [tampered, suppressed, approvalChanged] = await messages(campaignId);

  await pool.query("update public.outreach_messages set body = $2 where id = $1", [
    tampered.id,
    BODY.replace("short call", "short call and a 50% discount"),
  ]);
  await pool.query(
    `insert into public.suppression_entries (business_id, type, value_normalized, reason) values ($1, 'email', $2, 'manual')`,
    [A, suppressed.to_email],
  );
  assert.equal(await dispatchOutreach(pool, sender(TUESDAY_10H)), 1);
  const rows = await messages(campaignId);
  const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
  assert.equal(byId[tampered.id].status, "cancelled");
  assert.equal(byId[tampered.id].status_reason, "content differs from what was approved");
  assert.equal(byId[suppressed.id].status, "cancelled");
  assert.equal(byId[suppressed.id].status_reason, "recipient is suppressed");
  assert.equal(byId[approvalChanged.id].status, "sending");

  // Editing the stored approval itself is caught too.
  const { campaignId: second } = await approvedCampaign("guard2", 1);
  await pool.query(
    `update public.approval_requests set payload = jsonb_set(payload, '{dailySendLimit}', '200')
      where id = (select approval_id from public.prospect_campaigns where id = $1)`,
    [second],
  );
  await dispatchOutreach(pool, sender(TUESDAY_10H));
  const [blocked] = await messages(second);
  assert.equal(blocked.status, "cancelled");
  assert.equal(blocked.status_reason, "Content differs from what was approved.");
});

test("test mode delivers to the tester only; opting out of a test suppresses no one", async () => {
  await setSettings({ enabled: true, testMode: true, testRecipient: "luke@camluk.test" });
  const { campaignId } = await approvedCampaign("testmode", 1);
  assert.equal(await dispatchOutreach(pool, sender(TUESDAY_10H)), 1);
  const [row] = await messages(campaignId);
  assert.equal(row.test_delivery, true);
  assert.equal(row.send_input.to, "luke@camluk.test");
  assert.equal(row.send_input.subject, `[TEST for ${row.to_email}] ${row.subject}`);
  const link = row.send_input.text.match(/(http\S+unsubscribe\?t=[A-Za-z0-9_-]+)/)[1];
  assert.equal((await fetch(link, { method: "POST" })).status, 200);
  assert.equal(
    (
      await pool.query("select 1 from public.suppression_entries where value_normalized = $1", [
        row.to_email,
      ])
    ).rowCount,
    0,
  );
});

test("a send that never confirms is marked unconfirmed, not resent", async () => {
  await setSettings({ enabled: true, testMode: false });
  const { campaignId } = await approvedCampaign("timeout", 1);
  await dispatchOutreach(pool, sender(TUESDAY_10H));
  const [row] = await messages(campaignId);
  await pool.query(
    `update public.workflow_executions set status = 'triggered', attempt = 1, deadline_at = now() - interval '1 second' where id = $1`,
    [row.workflow_execution_id],
  );
  const { sweepTimedOutExecutions } =
    await import("../../src/engine/integrations/n8n/executions.js");
  await sweepTimedOutExecutions(pool);
  const [after] = await messages(campaignId);
  assert.equal(after.status, "unconfirmed");
  const campaign = await pool.query("select status from public.prospect_campaigns where id = $1", [
    campaignId,
  ]);
  assert.equal(campaign.rows[0].status, "completed");
});

test("inbound events: bounces, opt-out replies, interested replies, auto-replies and duplicates", async () => {
  await setSettings({ enabled: true, testMode: false });
  const { campaignId } = await approvedCampaign("inbound", 4);
  assert.equal(await dispatchOutreach(pool, sender(TUESDAY_10H)), 4);
  const sentRows = await messages(campaignId);
  for (const [i, row] of sentRows.entries()) await completeSend(row, `re_in_${i}`);
  const [bounced, optOut, interested, auto] = await messages(campaignId);

  const events = (list: unknown[], businessId = A) =>
    signedPost("/api/integrations/n8n/events", { businessId, events: list });

  // Business B's signed batch cannot touch business A's messages.
  const foreign = await events([{ id: "b-1", type: "bounce", providerMessageId: "re_in_0" }], B);
  assert.deepEqual(foreign.body, { received: 1, recorded: 1, duplicates: 0, unmatched: 1 });

  const result = await events([
    { id: "evt-bounce", type: "bounce", providerMessageId: "re_in_0" },
    {
      id: "<reply-1@mail>",
      type: "reply",
      from: `Owner <${optOut.to_email.toUpperCase()}>`,
      subject: `Re: ${optOut.subject}`,
      text: "Please remove me from your list.\n\nOn Tue someone wrote:\n> Hello",
    },
    {
      id: "<reply-2@mail>",
      type: "reply",
      // A person at the same company answers the message sent to info@.
      from: `Thandi <thandi@${interested.to_email.split("@")[1]}>`,
      subject: `Re: ${interested.subject}`,
      text: "Yes, this sounds useful. Can we talk on Thursday?",
    },
    {
      id: "<reply-3@mail>",
      type: "reply",
      from: auto.to_email,
      subject: "Automatic reply: Orders on WhatsApp",
      text: "I am out of the office until Monday.",
    },
    { id: "<unknown@mail>", type: "reply", from: "stranger@nowhere.test", text: "Hi" },
  ]);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { received: 5, recorded: 5, duplicates: 0, unmatched: 1 });
  assert.deepEqual(
    (await events([{ id: "evt-bounce", type: "bounce", providerMessageId: "re_in_0" }])).body,
    {
      received: 1,
      recorded: 0,
      duplicates: 1,
      unmatched: 0,
    },
  );

  const stages = await pool.query<{ to_email: string; stage: string; status: string }>(
    `select m.to_email, cp.stage, m.status from public.outreach_messages m
       join public.campaign_prospects cp on cp.id = m.campaign_prospect_id
      where m.campaign_id = $1`,
    [campaignId],
  );
  const stageOf = Object.fromEntries(stages.rows.map((row) => [row.to_email, row]));
  assert.deepEqual(stageOf[bounced.to_email], {
    to_email: bounced.to_email,
    stage: "excluded",
    status: "bounced",
  });
  assert.equal(stageOf[optOut.to_email].stage, "opted_out");
  assert.equal(stageOf[interested.to_email].stage, "replied");
  assert.equal(stageOf[auto.to_email].stage, "contacted", "auto-replies change nothing");

  const suppressed = await pool.query<{ value_normalized: string; reason: string }>(
    "select value_normalized, reason from public.suppression_entries where business_id = $1 order by value_normalized",
    [A],
  );
  assert.ok(
    suppressed.rows.some((r) => r.value_normalized === bounced.to_email && r.reason === "bounce"),
  );
  assert.ok(
    suppressed.rows.some((r) => r.value_normalized === optOut.to_email && r.reason === "opt_out"),
  );

  const classifications = await pool.query<{
    external_ref: string;
    classification: string;
    classified_by: string;
    handled: boolean;
  }>(
    `select external_ref, classification, classified_by, handled from public.outreach_events
      where business_id = $1 and type = 'reply' order by external_ref`,
    [A],
  );
  assert.deepEqual(
    classifications.rows.map((r) => [r.external_ref, r.classification, r.classified_by, r.handled]),
    [
      ["<reply-1@mail>", "unsubscribe", "rules", true],
      ["<reply-2@mail>", "interested", "model", false],
      ["<reply-3@mail>", "auto_reply", "rules", true],
      // Unrelated mail is recorded but never sent to a model.
      ["<unknown@mail>", null, null, true],
    ],
  );

  // The interested reply is now a customer and a lead in the CRM.
  const lead = await pool.query<{
    status: string;
    notes: string;
    service_category: string;
    email: string;
    tags: string[];
  }>(
    `select l.status, l.notes, l.service_category, c.email, c.tags from public.leads l
       join public.customers c on c.id = l.customer_id where l.business_id = $1`,
    [A],
  );
  assert.equal(lead.rows.length, 1);
  assert.equal(lead.rows[0].email, `thandi@${interested.to_email.split("@")[1]}`);
  assert.equal(lead.rows[0].status, "new");
  assert.deepEqual(lead.rows[0].tags, ["outreach"]);
  assert.match(lead.rows[0].notes, /Can we talk on Thursday/);

  // Unsigned or forged batches are refused.
  const forged = await fetch(`${base}/api/integrations/n8n/events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ businessId: A, events: [{ id: "x", type: "bounce" }] }),
  });
  assert.equal(forged.status, 401);
});

test("settings: members read only, admins may test, only the owner may go live", async () => {
  const put = (user: string, body: Record<string, unknown>) =>
    fetch(`${base}/api/engine/outreach/settings`, {
      method: "PUT",
      headers: { "content-type": "application/json", "x-test-user": user },
      body: JSON.stringify(body),
    });
  const settings = {
    enabled: true,
    testMode: true,
    testRecipient: "luke@camluk.test",
    senderName: "Camluk Technologies",
    postalAddress: "12 Example Road, Harare",
    timezone: "Africa/Harare",
    windowStartHour: 8,
    windowEndHour: 17,
    sendDays: [1, 2, 3, 4, 5],
  };
  assert.equal((await put(MEMBER, settings)).status, 403);
  assert.equal((await put(ADMIN, settings)).status, 200);
  assert.equal((await put(ADMIN, { ...settings, testMode: false })).status, 403);
  assert.equal((await put(OWNER, { ...settings, testMode: false })).status, 200);
  const missing = await put(OWNER, { ...settings, testRecipient: null });
  assert.equal(missing.status, 400);
  assert.match(((await missing.json()) as { message: string }).message, /test recipient/);
  assert.equal((await put(OWNER, { ...settings, postalAddress: "" })).status, 400);
  assert.equal((await put(OWNER, { ...settings, timezone: "Mars/Olympus" })).status, 400);
  const read = await fetch(`${base}/api/engine/outreach/settings`, {
    headers: { "x-test-user": MEMBER },
  });
  const body = (await read.json()) as { settings: { testMode: boolean } };
  assert.equal(body.settings.testMode, false);
  const audit = await pool.query(
    "select metadata from public.audit_events where action = 'outreach.settings_updated' order by id",
  );
  assert.ok(audit.rows.some((row) => row.metadata.wentLive === true));
});

test("an email-only customer is allowed; a customer with neither phone nor email is not", async () => {
  await pool.query(
    `insert into public.customers (business_id, email) values ($1, 'only-email@x.test')`,
    [A],
  );
  await assert.rejects(
    pool.query(`insert into public.customers (business_id, name) values ($1, 'Nobody')`, [A]),
  );
});

test("reporting: funnel, pause/resume, reply inbox and human review", async () => {
  await setSettings({ enabled: true, testMode: false });
  const { campaignId } = await approvedCampaign("report", 3);
  const api = (user: string, method: string, path: string, body?: unknown) =>
    fetch(`${base}/api/engine${path}`, {
      method,
      headers: { "content-type": "application/json", "x-test-user": user },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).then(async (r) => ({ status: r.status, body: (await r.json()) as Record<string, any> }));

  // Pausing stops sending at once; members cannot pause.
  assert.equal((await api(MEMBER, "POST", `/campaigns/${campaignId}/pause`)).status, 403);
  assert.deepEqual((await api(ADMIN, "POST", `/campaigns/${campaignId}/pause`)).body, {
    status: "paused",
  });
  assert.equal(await dispatchOutreach(pool, sender(TUESDAY_10H)), 0);
  assert.equal((await api(ADMIN, "POST", `/campaigns/${campaignId}/pause`)).status, 409);
  assert.equal((await api(ADMIN, "POST", `/campaigns/${campaignId}/explode`)).status, 404);
  assert.deepEqual((await api(ADMIN, "POST", `/campaigns/${campaignId}/resume`)).body, {
    status: "active",
  });
  assert.equal(await dispatchOutreach(pool, sender(TUESDAY_10H)), 3);
  for (const [i, row] of (await messages(campaignId)).entries())
    await completeSend(row, `re_rep_${i}`);
  const [first, second, third] = await messages(campaignId);

  // One unclear reply (no model available here: a person must decide), one bounce.
  interestedClassifier = { classify: async () => "needs_review" };
  await signedPost("/api/integrations/n8n/events", {
    businessId: A,
    events: [
      {
        id: "<rep-1>",
        type: "reply",
        from: first.to_email,
        subject: "Re: hi",
        text: "Who is this?",
      },
      {
        id: "<rep-2>",
        type: "reply",
        from: second.to_email,
        subject: "Re: hi",
        text: "Hmm, maybe.",
      },
      { id: "rep-bounce", type: "bounce", providerMessageId: "re_rep_2" },
    ],
  });
  interestedClassifier = { classify: async () => "interested" };

  const funnel = (await api(MEMBER, "GET", `/campaigns/${campaignId}`)).body;
  assert.deepEqual(
    {
      recipients: funnel.campaign.recipients,
      sent: funnel.campaign.sent,
      replied: funnel.campaign.replied,
      interested: funnel.campaign.interested,
      bounced: funnel.campaign.bounced,
      scheduled: funnel.campaign.scheduled,
    },
    { recipients: 3, sent: 2, replied: 2, interested: 0, bounced: 1, scheduled: 0 },
  );
  assert.equal(funnel.messages.length, 3);
  assert.equal(funnel.events.length, 3);
  const list = (await api(MEMBER, "GET", "/campaigns")).body.campaigns as Array<{ id: string }>;
  assert.ok(list.some((c) => c.id === campaignId));

  // The inbox shows the two open replies; a person marks one interested (a lead, once)
  // and the other as an opt-out (suppressed).
  const inbox = (await api(MEMBER, "GET", "/replies")).body.replies as Array<Record<string, any>>;
  const mine = inbox.filter((r) => r.campaign_id === campaignId);
  assert.equal(mine.length, 2);
  const byFrom = Object.fromEntries(mine.map((r) => [r.from_email, r]));
  const leadsBefore = (
    await pool.query("select count(*)::int as n from public.leads where business_id = $1", [A])
  ).rows[0].n;
  const reviewed = await api(MEMBER, "PATCH", `/replies/${byFrom[first.to_email].id}`, {
    classification: "interested",
    handled: true,
  });
  assert.equal(reviewed.status, 200);
  assert.deepEqual(reviewed.body.reply.classified_by, "user");
  await api(MEMBER, "PATCH", `/replies/${byFrom[first.to_email].id}`, {
    classification: "not_now",
  });
  await api(MEMBER, "PATCH", `/replies/${byFrom[first.to_email].id}`, {
    classification: "interested",
  });
  const leadsAfter = (
    await pool.query("select count(*)::int as n from public.leads where business_id = $1", [A])
  ).rows[0].n;
  assert.equal(leadsAfter, leadsBefore + 1, "promoted once");

  await api(MEMBER, "PATCH", `/replies/${byFrom[second.to_email].id}`, {
    classification: "unsubscribe",
    handled: true,
  });
  const suppressed = await pool.query(
    "select reason from public.suppression_entries where business_id = $1 and value_normalized = $2",
    [A, second.to_email],
  );
  assert.deepEqual(suppressed.rows, [{ reason: "opt_out" }]);
  const stage = await pool.query("select stage from public.campaign_prospects where id = $1", [
    second.campaign_prospect_id,
  ]);
  assert.equal(stage.rows[0].stage, "opted_out");

  const open = (await api(MEMBER, "GET", "/replies")).body.replies as Array<Record<string, any>>;
  assert.ok(!open.some((r) => r.campaign_id === campaignId), "both handled");
  assert.equal(
    (await api(MEMBER, "PATCH", `/replies/${byFrom[second.to_email].id}`, {})).status,
    400,
  );
  assert.equal(
    (
      await api(MEMBER, "PATCH", `/replies/${byFrom[second.to_email].id}`, {
        classification: "auto_reply",
      })
    ).status,
    400,
  );
  assert.equal(third.status, "sent", "read before the bounce arrived");
});

test("reporting is scoped to the signed-in business", async () => {
  const other = await pool.query<{ id: string }>(
    `insert into public.prospect_campaigns (business_id, name, summary, daily_send_limit, total_send_limit)
     values ($1, 'B campaign', 'Other business', 1, 1) returning id`,
    [B],
  );
  const response = await fetch(`${base}/api/engine/campaigns/${other.rows[0].id}`, {
    headers: { "x-test-user": OWNER },
  });
  assert.equal(response.status, 404);
  const pause = await fetch(`${base}/api/engine/campaigns/${other.rows[0].id}/pause`, {
    method: "POST",
    headers: { "x-test-user": OWNER },
  });
  assert.equal(pause.status, 409);
});
