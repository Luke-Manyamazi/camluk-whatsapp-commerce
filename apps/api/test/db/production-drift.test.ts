import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type pg from "pg";
import { camlukTables, createMigratedDatabase, dropDatabase } from "./harness.js";

// Production (inspected 2026-12-05) records migrations only up to 20260914170000 and
// received other changes by hand. This builds that exact state, then applies every
// pending migration the way `supabase db push` will.
const DB = "camluk_production_drift_test";
let db: pg.Client;

before(async () => {
  db = await createMigratedDatabase(DB, {
    recordedThrough: "20260914170000",
    driftFixture: "production-drift-2026-12-05.sql",
  });
});

after(async () => {
  if (db) await dropDatabase(db, DB);
});

async function columns(table: string): Promise<string[]> {
  const { rows } = await db.query<{ column_name: string }>(
    `select column_name from information_schema.columns
     where table_schema = 'public' and table_name = $1`,
    [table],
  );
  return rows.map((row) => row.column_name);
}

async function canSelectAs(role: string, table: string): Promise<boolean> {
  await db.query("begin");
  try {
    await db.query(`set local role ${role}`);
    await db.query(`select * from public.${table} limit 1`);
    return true;
  } catch {
    return false;
  } finally {
    await db.query("rollback");
  }
}

test("pending migrations apply cleanly to production's current state", async () => {
  for (const column of [
    "whatsapp_business_account_id",
    "verify_token_encrypted",
    "graph_api_version",
    "active",
  ]) {
    assert.ok((await columns("whatsapp_channels")).includes(column), `whatsapp_channels.${column}`);
  }
  for (const column of ["delivery_status", "delivery_error", "whatsapp_channel_id"]) {
    assert.ok((await columns("messages")).includes(column), `messages.${column}`);
  }
  assert.ok((await columns("business_onboarding")).includes("verification_completed"));
});

test("existing WhatsApp channels keep their state: active follows the old status column", async () => {
  const { rows } = await db.query<{ name: string; active: boolean }>(
    "select name, active from public.whatsapp_channels order by name",
  );
  assert.deepEqual(rows, [
    { name: "Main line", active: true },
    { name: "Old line", active: false },
  ]);
});

test("existing data is preserved", async () => {
  const counts = await db.query<{ t: string; n: string }>(
    `select 'customers' t, count(*)::text n from public.customers
     union all select 'conversations', count(*)::text from public.conversations
     union all select 'messages', count(*)::text from public.messages
     union all select 'onboarding', count(*)::text from public.business_onboarding`,
  );
  assert.deepEqual(Object.fromEntries(counts.rows.map((row) => [row.t, row.n])), {
    customers: "1",
    conversations: "1",
    messages: "1",
    onboarding: "1",
  });
});

test("Camluk tables end with RLS on and no browser-role access", async () => {
  for (const table of camlukTables()) {
    const { rows } = await db.query<{ relrowsecurity: boolean }>(
      "select relrowsecurity from pg_class where oid = $1::regclass",
      [`public.${table}`],
    );
    assert.equal(rows[0].relrowsecurity, true, `${table} RLS`);
    assert.equal(await canSelectAs("anon", table), false, `anon can read ${table}`);
  }
});

test("the other application's tables are left exactly as they were", async () => {
  const { rows } = await db.query<{ relrowsecurity: boolean }>(
    "select relrowsecurity from pg_class where oid = 'public.auth_users'::regclass",
  );
  assert.equal(rows[0].relrowsecurity, false);
  assert.equal(await canSelectAs("anon", "auth_users"), true);
});

test("new WhatsApp channels can be created the way the API inserts them", async () => {
  await db.query("begin");
  try {
    await db.query(
      `insert into public.whatsapp_channels
         (business_id, name, whatsapp_business_account_id, phone_number_id,
          access_token_encrypted, verify_token_encrypted, graph_api_version)
       values ('11111111-1111-4111-8111-111111111111', 'New line', 'waba-1', '1234567892',
               'iv.tag.data', 'iv.tag.data', 'v23.0')`,
    );
  } finally {
    await db.query("rollback");
  }
});
