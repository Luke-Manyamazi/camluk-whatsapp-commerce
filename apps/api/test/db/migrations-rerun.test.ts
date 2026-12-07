import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import type pg from "pg";
import { createMigratedDatabase, dropDatabase, migrationFiles, migrationsDir } from "./harness.js";

// Production had some of these changes applied by hand before `supabase db push` ran
// (2026-12-07: "column industry already exists"). The migrations from that point on must
// apply cleanly to a database that already has some or all of their changes.
const DB = "camluk_migrations_rerun_test";
const FROM = "20261208090000";
let db: pg.Client;

before(async () => {
  db = await createMigratedDatabase(DB);
});

after(async () => {
  if (db) await dropDatabase(db, DB);
});

test("migrations from 2026-12-08 on can be applied to a database that already has them", async () => {
  const files = migrationFiles().filter((file) => file.slice(0, 14) >= FROM);
  assert.ok(files.length >= 5);
  for (const file of files) {
    await assert.doesNotReject(
      db.query(readFileSync(path.join(migrationsDir, file), "utf8")),
      file,
    );
  }
  const { rows } = await db.query(
    `select count(*)::int as n from pg_constraint where conname = 'businesses_currency_code'`,
  );
  assert.equal(rows[0].n, 1);
});
