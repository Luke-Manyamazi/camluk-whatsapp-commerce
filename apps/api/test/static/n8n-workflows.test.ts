import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { signPayload, verifySignature } from "../../src/engine/integrations/n8n/signing.js";
import { callbackBody } from "../../src/routes/integrations.js";
import { inboundBatchSchema } from "../../src/engine/outreach/inbound.js";
import crypto from "node:crypto";

// Runs the JavaScript inside the importable n8n workflows (n8n/workflows/*.json) against
// the API's own signer and callback schema, so the two sides cannot drift apart.

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../../..");
const nodeRequire = createRequire(import.meta.url);
const SIGNING = "s".repeat(40);
const CALLBACK = "c".repeat(40);

type Workflow = {
  nodes: Array<{ name: string; type: string; parameters: Record<string, any> }>;
  connections: Record<string, { main: Array<Array<{ node: string }>> }>;
};
const load = (file: string) =>
  JSON.parse(readFileSync(path.join(root, "n8n/workflows", file), "utf8")) as Workflow;

function runCode(
  workflow: Workflow,
  nodeName: string,
  context: { nodes: Record<string, unknown>; input?: unknown },
) {
  const code = workflow.nodes.find((node) => node.name === nodeName)!.parameters.jsCode as string;
  const $ = (name: string) => ({ first: () => ({ json: context.nodes[name] }) });
  const $input = { first: () => ({ json: context.input }) };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const fn = new Function("require", "$", "$input", "$execution", code);
  return fn(nodeRequire, $, $input, { id: 77 }) as Array<{ json: Record<string, any> }>;
}

const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor as new (
  ...args: string[]
) => (...args: unknown[]) => Promise<unknown>;

/** Runs an async Code node with `this.helpers` and a multi-item `$input`. */
async function runAsyncCode(
  workflow: Workflow,
  nodeName: string,
  context: {
    nodes?: Record<string, unknown>;
    items: Array<{ json: unknown; binary?: unknown }>;
    rawBody?: string;
  },
) {
  const code = workflow.nodes.find((node) => node.name === nodeName)!.parameters.jsCode as string;
  const $ = (name: string) => ({ first: () => ({ json: context.nodes?.[name] }) });
  const $input = { first: () => context.items[0], all: () => context.items };
  const self = {
    helpers: { getBinaryDataBuffer: async () => Buffer.from(context.rawBody ?? "", "utf8") },
  };
  const fn = new AsyncFunction("require", "$", "$input", "$execution", code);
  return (await fn.call(self, nodeRequire, $, $input, { id: 77 })) as Array<{
    json: Record<string, any>;
  }>;
}

function signedRequest(body: Record<string, unknown>, secret = SIGNING) {
  const raw = JSON.stringify(body);
  const timestamp = Math.floor(Date.now() / 1000);
  return {
    headers: {
      "x-camluk-timestamp": String(timestamp),
      "x-camluk-signature": signPayload(secret, timestamp, raw),
    },
    body: JSON.parse(raw),
  };
}

const trigger = {
  executionId: "11111111-1111-4111-8111-111111111111",
  businessId: "22222222-2222-4222-8222-222222222222",
  workflowKey: "send_email",
  attempt: 1,
  callbackUrl: "https://api.example.com/api/integrations/n8n/callback",
  input: {
    from: "Camluk <hello@outreach.camluk.co.za>",
    to: "info@acme.co.zw",
    subject: "Hi",
    text: "Hello — ünïcode ✓",
  },
};
const settings = { signingSecret: SIGNING, callbackSecret: CALLBACK };

test("workflow paths match the seeded workflow definitions", () => {
  const sql = readFileSync(
    path.join(root, "supabase/migrations/20261207090000_n8n_integration.sql"),
    "utf8",
  );
  for (const [file, pathName] of [
    ["camluk-echo.json", "camluk-echo"],
    ["camluk-send-email.json", "camluk-send-email"],
  ]) {
    const webhook = load(file).nodes.find((node) => node.type === "n8n-nodes-base.webhook")!;
    assert.equal(webhook.parameters.path, pathName);
    assert.ok(sql.includes(`'${pathName}'`), `${pathName} is seeded`);
  }
});

test("the n8n verify step accepts the API's signature and rejects forgeries", () => {
  const workflow = load("camluk-send-email.json");
  const ok = runCode(workflow, "Verify Camluk signature", {
    nodes: { "Camluk settings": settings, Webhook: signedRequest(trigger) },
  });
  assert.deepEqual(ok[0].json, trigger);

  const forged = signedRequest(trigger, "x".repeat(40));
  assert.throws(
    () =>
      runCode(workflow, "Verify Camluk signature", {
        nodes: { "Camluk settings": settings, Webhook: forged },
      }),
    /Bad signature/,
  );
  const tampered = signedRequest(trigger);
  tampered.body.input.to = "someone@else.test";
  assert.throws(
    () =>
      runCode(workflow, "Verify Camluk signature", {
        nodes: { "Camluk settings": settings, Webhook: tampered },
      }),
    /Bad signature/,
  );
  assert.throws(
    () =>
      runCode(workflow, "Verify Camluk signature", {
        nodes: {
          "Camluk settings": { ...settings, signingSecret: "PASTE N8N_SIGNING_SECRET HERE" },
          Webhook: signedRequest(trigger),
        },
      }),
    /Set signingSecret/,
  );
});

function checkCallback(item: Record<string, any>) {
  assert.equal(item.url, trigger.callbackUrl);
  assert.deepEqual(
    verifySignature(CALLBACK, { timestamp: item.timestamp, signature: item.signature }, item.body),
    { ok: true },
  );
  const parsed = callbackBody.safeParse(JSON.parse(item.body));
  assert.ok(parsed.success, JSON.stringify(parsed.error?.issues));
  return parsed.data!;
}

test("send-email callbacks are signed and match the API's callback schema", () => {
  const workflow = load("camluk-send-email.json");
  const nodes = { "Camluk settings": settings, "Verify Camluk signature": trigger };
  const sent = runCode(workflow, "Build signed callback", { nodes, input: { id: "re_123" } });
  assert.deepEqual(checkCallback(sent[0].json), {
    executionId: trigger.executionId,
    businessId: trigger.businessId,
    status: "succeeded",
    output: { provider: "resend", providerMessageId: "re_123" },
    n8nExecutionId: "77",
  });
  const failed = runCode(workflow, "Build signed callback", {
    nodes,
    input: { error: { message: "Domain not verified" } },
  });
  const data = checkCallback(failed[0].json);
  assert.equal(data.status, "failed");
  assert.equal(data.error, "Domain not verified");
});

test("echo callbacks return the input", () => {
  const workflow = load("camluk-echo.json");
  const echo = { ...trigger, workflowKey: "echo", input: { message: "ping" } };
  const out = runCode(workflow, "Build signed callback", {
    nodes: { "Camluk settings": settings, "Verify Camluk signature": echo },
  });
  const data = checkCallback(out[0].json);
  assert.equal(data.status, "succeeded");
  assert.deepEqual((data.output as any).echo, { message: "ping" });
});

test("the email step sends with an idempotency key and the stored credential", () => {
  const send = load("camluk-send-email.json").nodes.find(
    (node) => node.name === "Send with Resend",
  )!;
  assert.equal(send.parameters.authentication, "genericCredentialType");
  assert.deepEqual(send.parameters.headerParameters.parameters[0], {
    name: "Idempotency-Key",
    value: "={{ $json.executionId }}",
  });
  assert.ok(!/re_[A-Za-z0-9]{8,}/.test(JSON.stringify(send)), "no API key in the workflow file");
});

const WHSEC_KEY = crypto.randomBytes(24);
const WHSEC = `whsec_${WHSEC_KEY.toString("base64")}`;
const inboundSettings = {
  businessId: "22222222-2222-4222-8222-222222222222",
  camlukApiUrl: "https://api.example.com/",
  callbackSecret: CALLBACK,
  resendWebhookSecret: WHSEC,
};

function svixSigned(event: unknown, key = WHSEC_KEY) {
  const raw = JSON.stringify(event);
  const id = "msg_2abc";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = crypto
    .createHmac("sha256", key)
    .update(`${id}.${timestamp}.${raw}`)
    .digest("base64");
  return {
    raw,
    headers: { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` },
  };
}

test("inbound: Resend events are accepted only with a valid provider signature", async () => {
  const workflow = load("camluk-inbound-events.json");
  const bounce = {
    type: "email.bounced",
    created_at: "2026-12-08T09:00:00.000Z",
    data: { email_id: "re_123", to: ["info@acme.co.zw"] },
  };
  const signed = svixSigned(bounce);
  const run = (headers: Record<string, string>, raw: string) =>
    runAsyncCode(workflow, "Verify Resend signature and map", {
      items: [{ json: { headers, body: JSON.parse(raw), settings: inboundSettings } }],
      rawBody: raw,
    });
  const out = await run(signed.headers, signed.raw);
  assert.deepEqual(out[0].json.event, {
    id: "resend:msg_2abc",
    type: "bounce",
    providerMessageId: "re_123",
    to: "info@acme.co.zw",
    receivedAt: "2026-12-08T09:00:00.000Z",
  });
  await assert.rejects(
    run(signed.headers, signed.raw.replace("re_123", "re_999")),
    /Bad provider signature/,
  );
  const forged = svixSigned(bounce, crypto.randomBytes(24));
  await assert.rejects(run(forged.headers, forged.raw), /Bad provider signature/);
  await assert.rejects(run({}, signed.raw), /Unsigned provider event/);
  const opened = svixSigned({ type: "email.opened", data: { email_id: "re_1" } });
  assert.deepEqual(await run(opened.headers, opened.raw), [], "untracked event types are dropped");
});

test("inbound: mailbox replies map to events and the batch is signed for the API", async () => {
  const workflow = load("camluk-inbound-events.json");
  const mapped = runCode(workflow, "Map reply", {
    nodes: {},
    input: {
      from: {
        value: [{ address: "thandi@acme.co.zw", name: "Thandi" }],
        text: "Thandi <thandi@acme.co.zw>",
      },
      to: "hello@camluk.co.za",
      subject: "Re: Orders on WhatsApp",
      text: "Yes, let's talk on Thursday.",
      date: "2026-12-08T09:30:00.000Z",
      messageId: "<abc@mail.acme.co.zw>",
    },
  });
  assert.deepEqual(mapped[0].json.event, {
    id: "mail:<abc@mail.acme.co.zw>",
    type: "reply",
    from: "thandi@acme.co.zw",
    to: "hello@camluk.co.za",
    subject: "Re: Orders on WhatsApp",
    text: "Yes, let's talk on Thursday.",
    receivedAt: "2026-12-08T09:30:00.000Z",
  });

  const signedBatch = await runAsyncCode(workflow, "Sign events for Camluk", {
    nodes: { "Camluk settings": { settings: inboundSettings } },
    items: [
      mapped[0],
      { json: { event: { id: "resend:1", type: "bounce", providerMessageId: "re_1" } } },
    ],
  });
  const item = signedBatch[0].json;
  assert.equal(item.url, "https://api.example.com/api/integrations/n8n/events");
  assert.deepEqual(
    verifySignature(CALLBACK, { timestamp: item.timestamp, signature: item.signature }, item.body),
    { ok: true },
  );
  const parsed = inboundBatchSchema.safeParse(JSON.parse(item.body));
  assert.ok(parsed.success, JSON.stringify(parsed.error?.issues));
  assert.equal(parsed.data!.events.length, 2);
});

test("inbound: the settings step keeps the raw body for signature checks", async () => {
  const workflow = load("camluk-inbound-events.json");
  const binary = { data: { data: "eyJ9" } };
  const out = await runAsyncCode(workflow, "Camluk settings", {
    items: [{ json: { headers: { a: "1" } }, binary }],
  });
  assert.deepEqual((out[0] as { binary?: unknown }).binary, binary);
  assert.equal(out[0].json.headers.a, "1");
  assert.ok(out[0].json.settings.callbackSecret);
});
