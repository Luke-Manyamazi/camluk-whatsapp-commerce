import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { SafeFetcher } from "../../src/engine/research/fetcher.js";
import {
  createBuiltinToolRegistry,
  type ToolDependencies,
} from "../../src/engine/tools/builtin.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, "../../../..");
export const migrationsDir = path.join(repoRoot, "supabase/migrations");

/** Migration files in the order Supabase applies them (lexical by timestamp prefix). */
export function migrationFiles(): string[] {
  return readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
}

function adminUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is required for database tests (a Postgres superuser connection, e.g. postgres://postgres:postgres@localhost:5432/postgres).",
    );
  }
  return url;
}

/**
 * Creates a fresh database, applies the Supabase shim and every migration in order,
 * and returns a connected client. Each call gets an isolated database.
 */
export async function createMigratedDatabase(
  name: string,
  options: { recordedThrough?: string; driftFixture?: string } = {},
): Promise<pg.Client> {
  const admin = new pg.Client({ connectionString: adminUrl() });
  await admin.connect();
  await admin.query(`drop database if exists ${name} with (force)`);
  await admin.query(`create database ${name}`);
  await admin.end();

  const url = new URL(adminUrl());
  url.pathname = `/${name}`;
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  await client.query(readFileSync(path.join(here, "supabase-shim.sql"), "utf8"));
  const apply = async (file: string) => {
    try {
      await client.query(readFileSync(path.join(migrationsDir, file), "utf8"));
    } catch (error) {
      // Close the connection so a failed migration fails the run instead of hanging it.
      await client.end().catch(() => undefined);
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  };
  const files = migrationFiles();
  if (options.recordedThrough && options.driftFixture) {
    // Simulate an environment whose history stops at `recordedThrough` and which then
    // received hand-applied changes (the drift fixture) before the remaining migrations.
    const recorded = files.filter((file) => file.slice(0, 14) <= options.recordedThrough!);
    for (const file of recorded) await apply(file);
    await client.query(readFileSync(path.join(here, "fixtures", options.driftFixture), "utf8"));
    for (const file of files.filter((file) => !recorded.includes(file))) await apply(file);
    return client;
  }
  for (const file of files) await apply(file);
  return client;
}

export async function dropDatabase(client: pg.Client, name: string): Promise<void> {
  await client.end();
  const admin = new pg.Client({ connectionString: adminUrl() });
  await admin.connect();
  await admin.query(`drop database if exists ${name} with (force)`);
  await admin.end();
}

/** Tables created by this application's migrations (other apps may share the schema). */
export function camlukTables(): string[] {
  const sql = migrationFiles()
    .map((file) => readFileSync(path.join(migrationsDir, file), "utf8"))
    .join("\n")
    .replace(/--.*$/gm, "")
    .toLowerCase();
  const names = [...sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([a-z0-9_.]+)/g)]
    .map((match) => match[1].replace(/^public\./, ""))
    .filter((name) => !name.includes("."));
  return [...new Set(names)].sort();
}

/** Opens an extra connection to a database created by createMigratedDatabase. */
export async function connectTo(name: string): Promise<pg.Client> {
  const url = new URL(adminUrl());
  url.pathname = `/${name}`;
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  return client;
}

/** A connection pool for engine code under test. */
export function poolFor(name: string): pg.Pool {
  const url = new URL(adminUrl());
  url.pathname = `/${name}`;
  return new pg.Pool({ connectionString: url.toString(), max: 4 });
}

/** Engine tools for tests: no network discovery, and a fetcher that refuses everything. */
export function testToolRegistry(db: pg.Pool, overrides: Partial<ToolDependencies> = {}) {
  return createBuiltinToolRegistry({
    fetcher: overrides.fetcher ?? new SafeFetcher({ db, isAllowedAddress: () => false }),
    discovery: overrides.discovery ?? {
      name: "none",
      async search() {
        return [];
      },
    },
  });
}

/**
 * Links a researched prospect (evidence + generic email contact) to an objective, as if
 * the research step had found it, so later steps (qualify, match, pitch, propose) have
 * real input without network access.
 */
export async function seedResearchedProspect(
  db: pg.Pool | pg.Client,
  businessId: string,
  objectiveId: string,
  name = "Acme Hardware",
): Promise<{ prospectId: string; evidenceId: string; contactId: string }> {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const prospect = await db.query<{ id: string }>(
    `insert into public.prospect_companies
       (business_id, name, normalized_name, primary_domain, website_url, status, source, profile)
     values ($1, $2, lower($2), $3, $4, 'researched', 'manual',
             jsonb_build_object('summary', 'Hardware supplier in Harare; customers order by phone or WhatsApp.'))
     returning id`,
    [businessId, name, `${slug}.co.zw`, `https://${slug}.co.zw/`],
  );
  const prospectId = prospect.rows[0].id;
  const evidence = await db.query<{ id: string }>(
    `insert into public.prospect_evidence
       (business_id, prospect_company_id, source_url, http_status, robots_allowed, excerpt)
     values ($1, $2, $3, 200, true, 'Call or WhatsApp us to order.') returning id`,
    [businessId, prospectId, `https://${slug}.co.zw/`],
  );
  const contact = await db.query<{ id: string }>(
    `insert into public.prospect_contacts
       (business_id, prospect_company_id, email, email_type, source_evidence_id)
     values ($1, $2, $3, 'generic', $4) returning id`,
    [businessId, prospectId, `info@${slug}.co.zw`, evidence.rows[0].id],
  );
  await db.query(
    `insert into public.objective_prospects (business_id, objective_id, prospect_company_id)
     values ($1, $2, $3)`,
    [businessId, objectiveId, prospectId],
  );
  return { prospectId, evidenceId: evidence.rows[0].id, contactId: contact.rows[0].id };
}
