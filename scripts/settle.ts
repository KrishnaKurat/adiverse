// Run from cron every ~10 minutes: `npm run settle`
import "./env";
import { runSettlement } from "../src/lib/settle";
import { pool } from "../src/db";

async function main() {

const r = await runSettlement();
console.log(new Date().toISOString(), "settlement", r);
await pool.end();

}
main();
