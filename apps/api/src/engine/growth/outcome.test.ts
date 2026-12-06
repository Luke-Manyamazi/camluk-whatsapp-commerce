import { test } from "node:test";
import assert from "node:assert/strict";
import { describeOutcome, type ObjectiveFunnel } from "./outcome.js";

const empty: ObjectiveFunnel = {
  searches: 1,
  searchErrors: [],
  candidatesFound: 0,
  saved: 0,
  researched: 0,
  qualified: 0,
  matched: 0,
  withEmail: 0,
  pitched: 0,
};

test("an empty search says so and suggests a better query", () => {
  const text = describeOutcome(empty, false);
  assert.match(text, /No campaign to approve/);
  assert.match(text, /returned no businesses/);
});

test("a failed search reports the error", () => {
  const text = describeOutcome(
    { ...empty, searchErrors: ["Google Places search failed (403): API not enabled"] },
    false,
  );
  assert.match(text, /search failed: Google Places search failed \(403\)/);
});

test("qualified prospects without email are explained", () => {
  const text = describeOutcome(
    { ...empty, candidatesFound: 5, saved: 5, researched: 4, qualified: 2, matched: 2 },
    false,
  );
  assert.match(text, /Found 5 businesses, researched 4, qualified 2/);
  assert.match(text, /publishes an email address/);
});

test("a proposed campaign points to approvals", () => {
  const text = describeOutcome(
    {
      ...empty,
      candidatesFound: 3,
      saved: 3,
      researched: 3,
      qualified: 2,
      matched: 2,
      withEmail: 1,
      pitched: 1,
    },
    true,
  );
  assert.match(text, /waiting for your approval/);
});
