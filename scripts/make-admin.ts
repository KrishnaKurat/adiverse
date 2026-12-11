// Usage: npx tsx scripts/make-admin.ts someone@example.com [SUPERADMIN|ADMIN|MODERATOR]
import "./env";
import { eq } from "drizzle-orm";
import { db, schema, pool } from "../src/db";

async function main() {

const [email, role = "SUPERADMIN"] = process.argv.slice(2);
if (!email) { console.error("Usage: tsx scripts/make-admin.ts <email> [role]"); process.exit(1); }
const r = await db.update(schema.users).set({ adminRole: role as "SUPERADMIN" }).where(eq(schema.users.email, email.toLowerCase())).returning();
console.log(r.length ? `${email} is now ${role}` : `No user with email ${email}`);
await pool.end();

}
main();
