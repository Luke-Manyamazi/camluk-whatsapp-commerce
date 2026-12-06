import test from "node:test";
import assert from "node:assert/strict";
import { canonicalJson, payloadHash, redact } from "./integrity.js";
import { fromModelToolName, toModelToolName } from "./models/types.js";

test("canonical JSON ignores key order and undefined values", () => {
  assert.equal(
    canonicalJson({ b: 1, a: { d: 2, c: [3, { z: 1, y: 2 }] } }),
    canonicalJson({ a: { c: [3, { y: 2, z: 1 }], d: 2 }, b: 1 }),
  );
  assert.equal(canonicalJson({ a: 1, b: undefined }), '{"a":1}');
});

test("payload hash changes with any content change", () => {
  const approved = { subject: "Hello", body: "We help clinics", limit: 20 };
  assert.match(payloadHash(approved), /^[0-9a-f]{64}$/);
  assert.equal(
    payloadHash(approved),
    payloadHash({ limit: 20, body: "We help clinics", subject: "Hello" }),
  );
  assert.notEqual(payloadHash(approved), payloadHash({ ...approved, body: "We help clinics!" }));
  assert.notEqual(payloadHash(approved), payloadHash({ ...approved, limit: 21 }));
});

test("redaction removes credentials and bounds size", () => {
  const out = redact({
    apiKey: "sk-123",
    nested: { access_token: "t", Authorization: "Bearer x", ok: "visible" },
    list: [{ password: "p" }],
    long: "x".repeat(5000),
  }) as Record<string, unknown>;
  assert.equal(out.apiKey, "[redacted]");
  assert.deepEqual(out.nested, {
    access_token: "[redacted]",
    Authorization: "[redacted]",
    ok: "visible",
  });
  assert.deepEqual(out.list, [{ password: "[redacted]" }]);
  assert.ok((out.long as string).length < 4100);
});

test("tool keys round-trip through provider-safe names", () => {
  assert.equal(toModelToolName("services.list"), "services__list");
  assert.equal(fromModelToolName("services__list"), "services.list");
  assert.match(toModelToolName("prospects.find_duplicates"), /^[a-zA-Z0-9_-]{1,64}$/);
});
