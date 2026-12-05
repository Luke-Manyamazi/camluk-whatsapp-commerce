import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Fast checks over the migration SQL that run on every CI build without a database.
// The database tests (test/db) verify the same guarantees against a real Postgres.

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const migrationsDir = path.join(repoRoot, "supabase/migrations");
const files = readdirSync(migrationsDir)
  .filter((file) => file.endsWith(".sql"))
  .sort();
const sql = files
  .map((file) => readFileSync(path.join(migrationsDir, file), "utf8"))
  .join("\n")
  .replace(/--.*$/gm, "")
  .toLowerCase();

const normalise = (name: string) => name.replace(/^public\./, "");

test("every table created by a migration enables RLS and revokes browser roles", () => {
  const created = new Set(
    [...sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([a-z0-9_.]+)/g)]
      .map((match) => normalise(match[1]))
      .filter((name) => !name.includes(".")),
  );
  const secured = new Set(
    [...sql.matchAll(/alter\s+table\s+([a-z0-9_.]+)\s+enable\s+row\s+level\s+security/g)].map(
      (match) => normalise(match[1]),
    ),
  );
  const missing = [...created].filter((table) => !secured.has(table));
  assert.deepEqual(
    missing,
    [],
    `tables without "enable row level security": ${missing.join(", ")}`,
  );

  const revoked = new Set(
    [...sql.matchAll(/revoke\s+all\s+on\s+(?:table\s+)?([a-z0-9_.,\s]+?)\s+from\s+anon/g)].flatMap(
      (match) => match[1].split(",").map((name) => normalise(name.trim())),
    ),
  );
  const exposed = [...created].filter((table) => !revoked.has(table));
  assert.deepEqual(
    exposed,
    [],
    `tables without an explicit browser-role revoke: ${exposed.join(", ")}`,
  );
});

test("migrations never change privileges schema-wide (the project is shared with another app)", () => {
  assert.doesNotMatch(sql, /on\s+all\s+(tables|sequences|functions)\s+in\s+schema/);
  assert.doesNotMatch(sql, /alter\s+default\s+privileges/);
});

test("migration file names are timestamped and unique", () => {
  const prefixes = files.map((file) => file.slice(0, 14));
  for (const file of files) assert.match(file, /^\d{14}_[a-z0-9_]+\.sql$/);
  assert.equal(new Set(prefixes).size, prefixes.length);
});

test("migrations live only in supabase/migrations", () => {
  for (const legacy of ["apps/api/src/database/migrations", "database/migrations"]) {
    assert.equal(existsSync(path.join(repoRoot, legacy)), false, `${legacy} should not exist`);
  }
});
