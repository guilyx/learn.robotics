/**
 * Apply migrations in ./drizzle to the database in DATABASE_URL.
 *   npm run db:migrate
 * With --if-configured it exits quietly when DATABASE_URL isn't set (used by vercel-build).
 */
import path from "node:path";

const url = process.env.DATABASE_URL;
const optional = process.argv.includes("--if-configured");

async function main() {
  if (!url || url.startsWith("pglite:")) {
    if (optional) {
      console.log("db:migrate: no Postgres DATABASE_URL, skipping (local dev migrates PGlite automatically).");
      return;
    }
    throw new Error("Set DATABASE_URL to a Postgres connection string.");
  }
  const postgres = (await import("postgres")).default;
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  const client = postgres(url, { max: 1, prepare: false });
  await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "drizzle") });
  await client.end();
  console.log("db:migrate: up to date.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
