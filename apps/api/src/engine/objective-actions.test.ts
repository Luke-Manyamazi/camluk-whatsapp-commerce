import test from "node:test";
import assert from "node:assert/strict";
import { allowedObjectiveActions, normalizeObjectiveText } from "./objective-actions.js";

test("running objectives can only be stopped", () => {
  assert.deepEqual(allowedObjectiveActions("running", false), ["cancel"]);
  assert.deepEqual(allowedObjectiveActions("planning", false), ["cancel"]);
});

test("failed and stopped objectives can be retried, started over or deleted", () => {
  assert.deepEqual(allowedObjectiveActions("failed", false), ["retry", "restart", "delete"]);
  assert.deepEqual(allowedObjectiveActions("cancelled", false), ["retry", "restart", "delete"]);
});

test("completed objectives can be started over or deleted, not retried", () => {
  assert.deepEqual(allowedObjectiveActions("completed", false), ["restart", "delete"]);
});

test("an approved campaign keeps its objective: no restart or delete", () => {
  assert.deepEqual(allowedObjectiveActions("completed", true), []);
  assert.deepEqual(allowedObjectiveActions("failed", true), ["retry"]);
  assert.deepEqual(allowedObjectiveActions("awaiting_approval", true), ["cancel"]);
  assert.deepEqual(allowedObjectiveActions("awaiting_approval", false), [
    "cancel",
    "restart",
    "delete",
  ]);
});

test("duplicate detection ignores case, spacing and trailing punctuation", () => {
  assert.equal(
    normalizeObjectiveText("  Find 5 shops in   Masvingo. "),
    normalizeObjectiveText("find 5 shops in masvingo"),
  );
  assert.notEqual(
    normalizeObjectiveText("Find 5 shops in Masvingo"),
    normalizeObjectiveText("Find 5 shops in Harare"),
  );
});
