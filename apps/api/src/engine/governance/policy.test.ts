import test from "node:test";
import assert from "node:assert/strict";
import { evaluatePolicy, type PolicyInput } from "./policy.js";

const base: PolicyInput = { toolKey: "x.y", riskClass: "read", toolEnabled: true, grant: "allow" };
const outbound = {
  inApprovedCampaign: true,
  contentMatchesApproval: true,
  recipientSuppressed: false,
  limitReached: false,
};
const fetch = { robotsAllowed: true, domainBlocked: false, rateLimited: false };

function decide(input: Partial<PolicyInput>) {
  return evaluatePolicy({ ...base, ...input });
}

test("disabled, ungranted, denied and over-budget tools are always denied", () => {
  assert.deepEqual(decide({ toolEnabled: false }), { decision: "deny", reason: "tool_disabled" });
  assert.deepEqual(decide({ grant: null }), { decision: "deny", reason: "not_granted" });
  assert.deepEqual(decide({ grant: "deny" }), { decision: "deny", reason: "denied_by_business" });
  assert.deepEqual(decide({ budgetExceeded: true }), {
    decision: "deny",
    reason: "budget_exceeded",
  });
  // Even a sensitive tool: denial wins over approval.
  assert.equal(decide({ riskClass: "sensitive", grant: null }).decision, "deny");
});

test("read and internal_write are allowed within grants", () => {
  assert.equal(decide({ riskClass: "read" }).decision, "allow");
  assert.equal(decide({ riskClass: "internal_write" }).decision, "allow");
});

test("a business can require approval for any granted tool", () => {
  assert.deepEqual(decide({ riskClass: "internal_write", grant: "require_approval" }), {
    decision: "require_approval",
    reason: "business_requires_approval",
    requiredRole: "admin",
  });
});

test("sensitive actions always need the owner, even if the business allows them", () => {
  assert.deepEqual(decide({ riskClass: "sensitive", grant: "allow" }), {
    decision: "require_approval",
    reason: "sensitive_action",
    requiredRole: "owner",
  });
});

test("external writes: suppression and limits deny; campaign and content need approval", () => {
  const write = (o: Partial<typeof outbound>, grant: PolicyInput["grant"] = "allow") =>
    decide({ riskClass: "external_write", grant, outbound: { ...outbound, ...o } });
  assert.equal(write({}).decision, "allow");
  assert.deepEqual(write({ recipientSuppressed: true }), {
    decision: "deny",
    reason: "recipient_suppressed",
  });
  assert.deepEqual(write({ limitReached: true }), {
    decision: "deny",
    reason: "send_limit_reached",
  });
  assert.equal(write({ inApprovedCampaign: false }).decision, "require_approval");
  assert.equal(write({ contentMatchesApproval: false }).decision, "require_approval");
  // Suppression is checked before any approval route.
  assert.equal(write({ recipientSuppressed: true }, "require_approval").decision, "deny");
  // No context means no send.
  assert.equal(decide({ riskClass: "external_write" }).decision, "deny");
});

test("external reads respect blocklists, robots.txt and rate limits", () => {
  const read = (f: Partial<typeof fetch>) =>
    decide({ riskClass: "external_read", fetch: { ...fetch, ...f } });
  assert.equal(read({}).decision, "allow");
  assert.equal(read({ domainBlocked: true }).decision, "deny");
  assert.equal(read({ robotsAllowed: false }).decision, "deny");
  assert.equal(read({ rateLimited: true }).decision, "deny");
  assert.equal(decide({ riskClass: "external_read" }).decision, "deny");
});
