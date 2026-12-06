import { test } from "node:test";
import assert from "node:assert/strict";
import { signPayload, verifySignature } from "./signing.js";
import { n8nConfigFromEnv } from "./client.js";

const SECRET = "s".repeat(40);
const NOW = 1_800_000_000;

test("a correctly signed body verifies", () => {
  const body = JSON.stringify({ a: 1 });
  const signature = signPayload(SECRET, NOW, body);
  assert.deepEqual(verifySignature(SECRET, { timestamp: String(NOW), signature }, body, NOW), {
    ok: true,
  });
});

test("tampering, wrong secret, stale or missing headers are rejected", () => {
  const body = JSON.stringify({ a: 1 });
  const signature = signPayload(SECRET, NOW, body);
  const check = (
    headers: { timestamp?: string; signature?: string },
    raw = body,
    secret = SECRET,
  ) => verifySignature(secret, headers, raw, NOW);
  assert.deepEqual(check({ timestamp: String(NOW), signature }, '{"a":2}'), {
    ok: false,
    reason: "bad_signature",
  });
  assert.deepEqual(check({ timestamp: String(NOW), signature }, body, "x".repeat(40)), {
    ok: false,
    reason: "bad_signature",
  });
  const old = NOW - 301;
  assert.deepEqual(check({ timestamp: String(old), signature: signPayload(SECRET, old, body) }), {
    ok: false,
    reason: "stale_timestamp",
  });
  assert.deepEqual(check({ timestamp: String(NOW) }), { ok: false, reason: "missing" });
  assert.deepEqual(check({ timestamp: "abc", signature }), { ok: false, reason: "missing" });
});

test("configuration requires distinct, long secrets and a public API URL", () => {
  const base = {
    N8N_WEBHOOK_BASE_URL: "https://camluk.app.n8n.cloud/",
    N8N_SIGNING_SECRET: "a".repeat(32),
    N8N_CALLBACK_SECRET: "b".repeat(32),
    PUBLIC_API_URL: "https://api.example.com",
  };
  assert.deepEqual(n8nConfigFromEnv(base), {
    webhookBaseUrl: "https://camluk.app.n8n.cloud",
    signingSecret: "a".repeat(32),
    callbackSecret: "b".repeat(32),
    callbackUrl: "https://api.example.com/api/integrations/n8n/callback",
  });
  assert.equal(n8nConfigFromEnv({ ...base, N8N_SIGNING_SECRET: "" }), null);
  assert.throws(
    () => n8nConfigFromEnv({ ...base, N8N_CALLBACK_SECRET: "a".repeat(32) }),
    /must be different/,
  );
  assert.throws(() => n8nConfigFromEnv({ ...base, N8N_SIGNING_SECRET: "short" }), /at least 32/);
  // Render sets RENDER_EXTERNAL_URL automatically.
  const { PUBLIC_API_URL: _omit, ...rest } = base;
  assert.equal(
    n8nConfigFromEnv({ ...rest, RENDER_EXTERNAL_URL: "https://api.onrender.com" })?.callbackUrl,
    "https://api.onrender.com/api/integrations/n8n/callback",
  );
});
