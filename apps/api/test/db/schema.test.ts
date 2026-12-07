import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import type pg from "pg";
import {
  createMigratedDatabase,
  dropDatabase,
  migrationFiles,
  migrationsDir,
  camlukTables,
} from "./harness.js";

const DB = "camluk_schema_test";
let db: pg.Client;

before(async () => {
  db = await createMigratedDatabase(DB);
});

after(async () => {
  if (db) await dropDatabase(db, DB);
});

async function columnExists(table: string, column: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `select 1 from information_schema.columns
     where table_schema = 'public' and table_name = $1 and column_name = $2`,
    [table, column],
  );
  return rowCount === 1;
}

/** Runs `sql` as `role` inside a rolled-back transaction and returns the error code, if any. */
async function attemptAs(role: string, sql: string): Promise<string | null> {
  await db.query("begin");
  try {
    await db.query(`set local role ${role}`);
    await db.query(sql);
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  } finally {
    await db.query("rollback");
  }
}

describe("schema built from supabase/migrations", () => {
  test("contains every column and table the API reads", async () => {
    const expected: Array<[string, string]> = [
      ["businesses", "status"],
      ["messages", "delivery_status"],
      ["messages", "delivery_error"],
      ["messages", "external_message_id"],
      ["messages", "whatsapp_channel_id"],
      ["conversations", "inbox_read_at"],
      ["customers", "tags"],
      ["customers", "notes"],
      ["platform_admins", "role"],
      ["business_onboarding", "verification_completed"],
      ["whatsapp_channels", "access_token_encrypted"],
    ];
    for (const [table, column] of expected) {
      assert.ok(await columnExists(table, column), `${table}.${column} is missing`);
    }
  });

  test("legacy consolidation migrations are idempotent (safe on production)", async () => {
    // The 2026-12-05 repair migrations must be safe to re-run against an already-migrated database.
    const rerun = migrationFiles().filter((file) => file.startsWith("202612051"));
    assert.ok(rerun.length >= 3);
    for (const file of rerun) {
      await db.query(readFileSync(path.join(migrationsDir, file), "utf8"));
    }
  });
});

describe("row level security and grants", () => {
  test("RLS is enabled on every Camluk table", async () => {
    const tables = camlukTables();
    assert.ok(tables.length >= 14, `expected at least 14 tables, found ${tables.length}`);
    const { rows } = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
         and c.relname = any($1)`,
      [tables],
    );
    assert.deepEqual(
      rows.map((row) => row.relname),
      [],
      "tables without row level security",
    );
  });

  test("anon and authenticated cannot read or write any Camluk table", async () => {
    for (const role of ["anon", "authenticated"]) {
      for (const table of camlukTables()) {
        assert.equal(
          await attemptAs(role, `select * from public.${table} limit 1`),
          "42501",
          `${role} can select from ${table}`,
        );
        assert.equal(
          await attemptAs(role, `delete from public.${table}`),
          "42501",
          `${role} can delete from ${table}`,
        );
      }
    }
  });

  test("tables belonging to another app in the shared project are untouched", async () => {
    const { rows } = await db.query<{ relrowsecurity: boolean }>(
      `select relrowsecurity from pg_class where oid = 'public.other_app_records'::regclass`,
    );
    assert.equal(rows[0].relrowsecurity, false, "our migrations changed another app's RLS");
    assert.equal(
      await attemptAs("anon", "select * from public.other_app_records limit 1"),
      null,
      "our migrations revoked another app's grants",
    );
  });

  test("the service role keeps access", async () => {
    assert.equal(await attemptAs("service_role", "select * from public.customers limit 1"), null);
  });
});

describe("tenant composite keys", () => {
  test("tenant-owned parent tables expose unique (business_id, id)", async () => {
    for (const table of [
      "services",
      "customers",
      "conversations",
      "leads",
      "whatsapp_channels",
      "automation_rules",
    ]) {
      const { rowCount } = await db.query(
        `select 1 from pg_constraint where conname = $1 and contype = 'u'`,
        [`${table}_business_id_id_key`],
      );
      assert.equal(rowCount, 1, `${table} lacks unique (business_id, id)`);
    }
  });

  test("a composite foreign key rejects cross-tenant references", async () => {
    await db.query("begin");
    try {
      const { rows: businesses } = await db.query<{ id: string }>(
        `insert into public.businesses (name, slug) values ('A', 'tenant-a'), ('B', 'tenant-b')
         returning id`,
      );
      const [a, b] = businesses.map((row) => row.id);
      const { rows: customers } = await db.query<{ id: string }>(
        `insert into public.customers (business_id, phone) values ($1, '263770000001') returning id`,
        [b],
      );
      await db.query(
        `create table public.composite_fk_probe (
           business_id uuid not null,
           customer_id uuid not null,
           foreign key (business_id, customer_id) references public.customers (business_id, id)
         )`,
      );
      await db.query("savepoint same_tenant");
      await db.query(`insert into public.composite_fk_probe values ($1, $2)`, [b, customers[0].id]);
      await db.query("savepoint cross_tenant");
      await assert.rejects(
        db.query(`insert into public.composite_fk_probe values ($1, $2)`, [a, customers[0].id]),
        (error: { code?: string }) => error.code === "23503",
      );
    } finally {
      await db.query("rollback");
    }
  });
});

test("migration folder is the single source of truth", () => {
  assert.ok(migrationFiles().length > 0);
  assert.match(migrationsDir, /supabase[/\\]migrations$/);
});

describe("automation governance tables", () => {
  test("change log and change requests enforce their checks and stay API-only", async () => {
    const client = db;
    {
      const { rows } = await client.query(
        `insert into public.businesses (name, slug) values ('Gov', 'gov-test') returning id`,
      );
      const business = rows[0].id as string;
      await client.query(
        `insert into public.automation_rule_changes (business_id, rule_name, action, actor_kind)
         values ($1, 'Pricing', 'reply_edited', 'business')`,
        [business],
      );
      await assert.rejects(
        client.query(
          `insert into public.automation_rule_changes (business_id, rule_name, action, actor_kind)
           values ($1, 'Pricing', 'hacked', 'business')`,
          [business],
        ),
      );
      const request = await client.query(
        `insert into public.automation_change_requests (business_id, message)
         values ($1, 'Please add a delivery reply') returning status`,
        [business],
      );
      assert.equal(request.rows[0].status, "open");
      await assert.rejects(
        client.query(
          `insert into public.automation_change_requests (business_id, message) values ($1, '   ')`,
          [business],
        ),
      );
      const grants = await client.query(
        `select count(*)::int as n from information_schema.role_table_grants
          where table_name in ('automation_rule_changes', 'automation_change_requests')
            and grantee in ('anon', 'authenticated')`,
      );
      assert.equal(grants.rows[0].n, 0);
      const rls = await client.query(
        `select bool_and(relrowsecurity) as on from pg_class
          where relname in ('automation_rule_changes', 'automation_change_requests')`,
      );
      assert.equal(rls.rows[0].on, true);
    }
  });
});

describe("automation fallback match type", () => {
  test("fallback rules need no keywords, unknown types are refused, and the migration re-runs", async () => {
    const { rows } = await db.query(
      `insert into public.businesses (name, slug) values ('Fallback', 'fallback-test') returning id`,
    );
    const business = rows[0].id as string;
    await db.query(
      `insert into public.automation_rules (business_id, name, match_type, keywords, response_text)
       values ($1, 'Welcome', 'fallback', '{}', 'Hi! How can we help?')`,
      [business],
    );
    await assert.rejects(
      db.query(
        `insert into public.automation_rules (business_id, name, match_type, keywords)
         values ($1, 'Bad', 'regex', '{hi}')`,
        [business],
      ),
    );
    const file = migrationFiles().find((name) => name.includes("automation_fallback_match"));
    assert.ok(file, "fallback migration exists");
    await db.query(readFileSync(path.join(migrationsDir, file), "utf8"));
    const constraints = await db.query(
      `select count(*)::int as n from pg_constraint
        where conrelid = 'public.automation_rules'::regclass
          and contype = 'c' and pg_get_constraintdef(oid) like '%match_type%'`,
    );
    assert.equal(constraints.rows[0].n, 1);
  });
});
