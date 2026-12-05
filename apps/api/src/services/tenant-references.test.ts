import test from "node:test";
import assert from "node:assert/strict";
import { parseReferenceIds } from "./tenant-references.js";

const id = "8f14e45f-ceea-467a-9575-9a5f1d2c3b4e";

test("accepts missing and empty references", () => {
  assert.deepEqual(parseReferenceIds({}), { ok: true });
  assert.deepEqual(parseReferenceIds({ customerId: null, conversationId: "" }), { ok: true });
});

test("accepts well-formed IDs", () => {
  assert.deepEqual(parseReferenceIds({ customerId: id, messageId: id }), {
    ok: true,
    customerId: id,
    messageId: id,
  });
});

test("rejects malformed or non-string IDs before any database lookup", () => {
  for (const bad of ["not-an-id", 42, { id }, `${id}' or 1=1`]) {
    const result = parseReferenceIds({ conversationId: bad });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 400);
  }
});
