// Applies database migrations (drizzle/ folder). Runs automatically before each Netlify build.
import "./env";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

async function main() {
  if (!process.env.DATABASE_URL) { console.log("migrate: DATABASE_URL not set, skipping"); return; }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  console.log("migrate: database is up to date");
  await pool.end();
}
main().catch((e) => { console.error("migrate failed:", e.message); process.exit(1); });
