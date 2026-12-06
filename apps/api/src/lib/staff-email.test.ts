import test from "node:test";
import assert from "node:assert/strict";
import { isStaffEmail, normaliseEmail, staffEmailDomains } from "./staff-email.js";

test("staff email domains default to camluk.co.zw and accept a configured list", () => {
  assert.deepEqual(staffEmailDomains(undefined), ["camluk.co.zw"]);
  assert.deepEqual(staffEmailDomains(" @Camluk.co.zw, camluk.co.za "), [
    "camluk.co.zw",
    "camluk.co.za",
  ]);
  assert.deepEqual(staffEmailDomains(" , "), ["camluk.co.zw"]);
});

test("only exact Camluk domains are staff emails", () => {
  const domains = ["camluk.co.zw"];
  assert.equal(isStaffEmail("tendai@camluk.co.zw", domains), true);
  assert.equal(isStaffEmail("tendai@CAMLUK.CO.ZW", domains), true);
  for (const email of [
    "tendai@gmail.com",
    "tendai@mail.camluk.co.zw",
    "tendai@camluk.co.zw.evil.com",
    "camluk.co.zw@gmail.com",
    "tendai@xcamluk.co.zw",
    "@camluk.co.zw",
  ])
    assert.equal(isStaffEmail(email, domains), false, email);
});

test("normaliseEmail trims, lowercases and rejects junk", () => {
  assert.equal(normaliseEmail("  Tendai@Camluk.co.zw "), "tendai@camluk.co.zw");
  assert.equal(normaliseEmail("not an email"), null);
  assert.equal(normaliseEmail(42), null);
});
