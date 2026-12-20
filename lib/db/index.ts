/**
 * Database access.
 *
 *  - DATABASE_URL=postgres://…   → real Postgres (Neon, Supabase, RDS…) via postgres.js.
 *                                   Run `npm run db:migrate` (Vercel runs it in `vercel-build`).
 *  - DATABASE_URL=pglite:<dir>    → embedded Postgres (PGlite) in that folder.
 *  - unset (local dev)            → embedded Postgres in ./.data/pglite, migrated automatically.
 *
 * The connection is created lazily so importing this module never touches a database.
 */
import fs from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export { schema };

const g = globalThis as unknown as { __learnroboticsDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  if (!g.__learnroboticsDb) {
    g.__learnroboticsDb = connect().catch((e) => {
      g.__learnroboticsDb = undefined;
      throw e;
    });
  }
  return g.__learnroboticsDb;
}

export function databaseKind(): "postgres" | "pglite" {
  const url = process.env.DATABASE_URL;
  return url && !url.startsWith("pglite:") ? "postgres" : "pglite";
}

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;

  if (url && !url.startsWith("pglite:")) {
    const postgres = (await import("postgres")).default;
    const { drizzle } = await import("drizzle-orm/postgres-js");
    // prepare:false keeps it compatible with transaction-mode poolers (Neon, Supabase, PgBouncer).
    const client = postgres(url, { prepare: false, max: 5, idle_timeout: 20, connect_timeout: 10 });
    return drizzle(client, { schema }) as unknown as Db;
  }

  if (process.env.VERCEL && !url) {
    throw new Error("DATABASE_URL is not set. Add a Postgres database (e.g. Neon from the Vercel Marketplace).");
  }

  const dir = url ? url.slice("pglite:".length) : path.join(process.cwd(), ".data", "pglite");
  if (!dir.startsWith("memory://")) fs.mkdirSync(dir, { recursive: true });
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const client = new PGlite(dir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return db as unknown as Db;
}
