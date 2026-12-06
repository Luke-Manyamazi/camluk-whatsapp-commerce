import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type pg from "pg";
import { createMigratedDatabase, dropDatabase } from "./harness.js";

const DB = "camluk_prospects_test";
let db: pg.Client;
const A = "dddddddd-0000-4000-8000-00000000000a";
const B = "dddddddd-0000-4000-8000-00000000000b";

async function code(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
}

async function prospect(
  business: string,
  name: string,
  domain: string | null,
  ref: string | null = null,
) {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.prospect_companies (business_id, name, normalized_name, primary_domain, source, source_ref)
     values ($1, $2, lower($2), $3, 'google_places', $4) returning id`,
    [business, name, domain, ref],
  );
  return rows[0].id;
}

before(async () => {
  db = await createMigratedDatabase(DB);
  await db.query(
    `insert into public.businesses (id, name, slug) values ($1, 'A', 'p-a'), ($2, 'B', 'p-b')`,
    [A, B],
  );
});

after(async () => {
  if (db) await dropDatabase(db, DB);
});

test("a business cannot hold the same prospect domain or source listing twice; other businesses can", async () => {
  await prospect(A, "Harare Hardware", "harare-hardware.co.zw", "places/1");
  assert.equal(await code(prospect(A, "Harare Hardware Pvt", "harare-hardware.co.zw")), "23505");
  assert.equal(await code(prospect(A, "Different name", null, "places/1")), "23505");
  await prospect(B, "Harare Hardware", "harare-hardware.co.zw", "places/1");
});

test("evidence and contacts cannot point at another business's prospect", async () => {
  const foreign = await prospect(B, "Foreign Co", "foreign.co.zw");
  assert.equal(
    await code(
      db.query(
        `insert into public.prospect_evidence (business_id, prospect_company_id, source_url, robots_allowed)
         values ($1, $2, 'https://foreign.co.zw/', true)`,
        [A, foreign],
      ),
    ),
    "23503",
  );
  assert.equal(
    await code(
      db.query(
        `insert into public.prospect_contacts (business_id, prospect_company_id, email)
         values ($1, $2, 'info@foreign.co.zw')`,
        [A, foreign],
      ),
    ),
    "23503",
  );
});

test("evidence excerpts are bounded and contacts need an email or phone", async () => {
  const id = await prospect(A, "Bounded Co", "bounded.co.zw");
  assert.equal(
    await code(
      db.query(
        `insert into public.prospect_evidence (business_id, prospect_company_id, source_url, robots_allowed, excerpt)
         values ($1, $2, 'https://bounded.co.zw/', true, repeat('x', 2001))`,
        [A, id],
      ),
    ),
    "23514",
  );
  assert.equal(
    await code(
      db.query(
        `insert into public.prospect_contacts (business_id, prospect_company_id, name) values ($1, $2, 'No contact')`,
        [A, id],
      ),
    ),
    "23514",
  );
});

test("deleting a converted customer keeps the prospect and clears only the link", async () => {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.customers (business_id, phone) values ($1, '263770000009') returning id`,
    [A],
  );
  const id = await prospect(A, "Converted Co", "converted.co.zw");
  await db.query(
    `update public.prospect_companies set converted_customer_id = $2, status = 'converted' where id = $1`,
    [id, rows[0].id],
  );
  await db.query(`delete from public.customers where id = $1`, [rows[0].id]);
  const after = await db.query(
    `select business_id, converted_customer_id from public.prospect_companies where id = $1`,
    [id],
  );
  assert.deepEqual(after.rows[0], { business_id: A, converted_customer_id: null });
});

test("crawl slots for one domain are spaced by the requested delay", async () => {
  const first = await db.query<{ wait: number }>(
    "select public.reserve_crawl_slot('slot.example', 3000) as wait",
  );
  const second = await db.query<{ wait: number }>(
    "select public.reserve_crawl_slot('slot.example', 3000) as wait",
  );
  const third = await db.query<{ wait: number }>(
    "select public.reserve_crawl_slot('slot.example', 3000) as wait",
  );
  assert.equal(first.rows[0].wait, 0);
  assert.ok(second.rows[0].wait > 2500 && second.rows[0].wait <= 3000, String(second.rows[0].wait));
  assert.ok(third.rows[0].wait > 5500 && third.rows[0].wait <= 6000, String(third.rows[0].wait));
});
