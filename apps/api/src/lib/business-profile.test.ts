import test from "node:test";
import assert from "node:assert/strict";
import { describeBusinessProfile, parseBusinessProfile } from "./business-profile.js";

test("parseBusinessProfile keeps only the keys that were sent", () => {
  const result = parseBusinessProfile({ industry: "  Hardware ", city: "" });
  assert.deepEqual(result, { ok: true, profile: { industry: "Hardware", city: null } });
});

test("parseBusinessProfile normalises website, email and currency", () => {
  const result = parseBusinessProfile({
    website: "savanna.co.zw",
    email: "Sales@Savanna.co.zw",
    currency: "zig",
    timezone: "Africa/Harare",
  });
  assert.ok(result.ok);
  assert.deepEqual(result.profile, {
    website: "https://savanna.co.zw",
    email: "sales@savanna.co.zw",
    currency: "ZIG",
    timezone: "Africa/Harare",
  });
});

test("parseBusinessProfile rejects bad values and unknown keys", () => {
  assert.equal(parseBusinessProfile({ email: "not-an-email" }).ok, false);
  assert.equal(parseBusinessProfile({ timezone: "Mars/Olympus" }).ok, false);
  assert.equal(parseBusinessProfile({ currency: "DOLLARS" }).ok, false);
  assert.equal(parseBusinessProfile({ description: "x".repeat(1001) }).ok, false);
  assert.equal(parseBusinessProfile({ status: "archived" }).ok, false);
});

test("parseBusinessProfile accepts no profile", () => {
  assert.deepEqual(parseBusinessProfile(undefined), { ok: true, profile: {} });
});

test("describeBusinessProfile lists filled fields only", () => {
  const text = describeBusinessProfile("Savanna", {
    industry: "Hardware retail",
    city: "Harare",
    country: "Zimbabwe",
    description: null,
    currency: "USD",
  });
  assert.equal(
    text,
    "About the business:\nName: Savanna\nIndustry: Hardware retail\nLocation: Harare, Zimbabwe\nCurrency: USD",
  );
  assert.equal(describeBusinessProfile("Savanna", {}), "");
});
