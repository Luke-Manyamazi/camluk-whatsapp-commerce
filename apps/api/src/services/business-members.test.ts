import test from "node:test";
import assert from "node:assert/strict";
import {
  addMemberSchema,
  decideAddMember,
  decideRemoval,
  decideRoleChange,
  memberStatus,
  updateMemberSchema,
} from "./business-members.js";

test("addMemberSchema normalises the email and accepts admin or member", () => {
  const parsed = addMemberSchema.parse({ email: "  Tendai@Example.COM ", role: "member" });
  assert.equal(parsed.email, "tendai@example.com");
  assert.equal(parsed.role, "member");
});

test("addMemberSchema rejects owner, unknown roles, bad emails and extra fields", () => {
  assert.equal(addMemberSchema.safeParse({ email: "a@b.co", role: "owner" }).success, false);
  assert.equal(addMemberSchema.safeParse({ email: "a@b.co", role: "boss" }).success, false);
  assert.equal(addMemberSchema.safeParse({ email: "not-an-email", role: "member" }).success, false);
  assert.equal(
    addMemberSchema.safeParse({ email: "a@b.co", role: "member", businessId: "x" }).success,
    false,
  );
});

test("updateMemberSchema only allows admin or member", () => {
  assert.equal(updateMemberSchema.safeParse({ role: "admin" }).success, true);
  assert.equal(updateMemberSchema.safeParse({ role: "owner" }).success, false);
});

test("staff logins can never be added as business members", () => {
  const result = decideAddMember({ userExists: true, isStaff: true, alreadyMember: false });
  assert.equal(result.ok, false);
  assert.equal(!result.ok && result.status, 409);
});

test("existing members are not added twice", () => {
  const result = decideAddMember({ userExists: true, isStaff: false, alreadyMember: true });
  assert.equal(result.ok, false);
});

test("existing accounts are linked and new emails are invited", () => {
  assert.deepEqual(decideAddMember({ userExists: true, isStaff: false, alreadyMember: false }), {
    ok: true,
    action: "link",
  });
  assert.deepEqual(decideAddMember({ userExists: false, isStaff: false, alreadyMember: false }), {
    ok: true,
    action: "invite",
  });
});

test("the owner can't be demoted or removed", () => {
  assert.equal(decideRoleChange("owner", "admin").ok, false);
  assert.equal(decideRemoval("owner").ok, false);
});

test("missing members return 404", () => {
  const change = decideRoleChange(null, "member");
  const removal = decideRemoval(null);
  assert.equal(!change.ok && change.status, 404);
  assert.equal(!removal.ok && removal.status, 404);
});

test("role changes report whether anything changed", () => {
  assert.deepEqual(decideRoleChange("member", "admin"), { ok: true, changed: true });
  assert.deepEqual(decideRoleChange("admin", "admin"), { ok: true, changed: false });
  assert.equal(decideRemoval("member").ok, true);
});

test("memberStatus is invited until the first sign-in", () => {
  assert.equal(memberStatus(null), "missing");
  assert.equal(memberStatus({ last_sign_in_at: null }), "invited");
  assert.equal(memberStatus({ last_sign_in_at: "2026-12-07T10:00:00Z" }), "active");
});
