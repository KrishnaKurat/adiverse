import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const g = globalThis as unknown as { __pool?: Pool };
const pool = g.__pool ?? new Pool({ connectionString: process.env.DATABASE_URL, max: process.env.NETLIFY ? 3 : 10, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
if (process.env.NODE_ENV !== "production") g.__pool = pool;

export const db = drizzle(pool, { schema });
export type DB = typeof db;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export { schema, pool };
