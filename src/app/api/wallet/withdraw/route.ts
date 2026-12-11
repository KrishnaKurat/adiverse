import { z } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok, body, bad } from "@/lib/http";
import { requireUser, audit } from "@/lib/auth";
import { ensureWallet, post } from "@/lib/wallet";
import { getSettings } from "@/lib/config";
import { rateLimit } from "@/lib/redis";

const Input = z.discriminatedUnion("method", [
  z.object({ method: z.literal("UPI"), amount: z.number().positive(), upiId: z.string().trim().regex(/^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/, "enter a valid UPI ID") }),
  z.object({ method: z.literal("BANK"), amount: z.number().positive(), accountNo: z.string().regex(/^\d{9,18}$/, "enter a valid account number"), ifsc: z.string().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "enter a valid IFSC"), holderName: z.string().trim().min(2).max(80) }),
]);

export const POST = route(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`wd:${u.id}`, 5, 3600);
  const d = await body(req, Input);
  const s = await getSettings();
  const amount = Math.round(d.amount * 100);
  if (amount < s.minWithdrawal) throw bad(`Minimum withdrawal is ₹${s.minWithdrawal / 100}.`);
  const open = await db.query.withdrawals.findFirst({ where: and(eq(schema.withdrawals.userId, u.id), inArray(schema.withdrawals.status, ["REQUESTED", "APPROVED"])) });
  if (open) throw bad("You already have a withdrawal in progress.");
  const tds = Math.round((amount * s.tdsPct) / 100);
  const w = await db.transaction(async (tx) => {
    const wallet = await ensureWallet(u.id, tx);
    const [row] = await tx.insert(schema.withdrawals).values({
      userId: u.id, amount, tds, netAmount: amount - tds, method: d.method,
      upiId: d.method === "UPI" ? d.upiId : null,
      accountMasked: d.method === "BANK" ? `XXXX${d.accountNo.slice(-4)}` : null,
      ifsc: d.method === "BANK" ? d.ifsc : null, holderName: d.method === "BANK" ? d.holderName : null,
    }).returning();
    await post(tx, wallet.id, -amount, "WITHDRAWAL", `Withdrawal to ${d.method === "UPI" ? d.upiId : `bank ${row.accountMasked}`}`, { type: "withdrawal", id: row.id });
    return row;
  });
  await audit(u.id, "withdrawal.requested", w.id, { amount });
  return ok({ withdrawal: w }, 201);
});
