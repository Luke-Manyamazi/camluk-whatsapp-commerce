import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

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
export async function createMigratedDatabase(name: string): Promise<pg.Client> {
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
  for (const file of migrationFiles()) {
    try {
      await client.query(readFileSync(path.join(migrationsDir, file), "utf8"));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  }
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
