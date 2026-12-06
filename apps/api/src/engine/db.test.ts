import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDatabaseUrl } from "./db.js";

const SECRET = "s3cr3t/pa!ss";

test("an unencoded password is rejected without echoing the URL", () => {
  const url = `postgresql://postgres.ref:${SECRET}@pooler.example.com:5432/postgres`;
  assert.throws(
    () => parseDatabaseUrl(url),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /percent-encoded/);
      assert.ok(!error.message.includes(SECRET), "message must not contain the password");
      assert.ok(!JSON.stringify(error).includes(SECRET), "error must not carry the input");
      return true;
    },
  );
});

test("a percent-encoded password is accepted", () => {
  const url = `postgresql://postgres.ref:${encodeURIComponent(SECRET)}@pooler.example.com:5432/postgres`;
  const parsed = parseDatabaseUrl(url);
  assert.equal(parsed.hostname, "pooler.example.com");
  assert.equal(decodeURIComponent(parsed.password), SECRET);
});

test("a non-Postgres URL is rejected", () => {
  assert.throws(() => parseDatabaseUrl("https://example.com"), /postgres:\/\//);
});
