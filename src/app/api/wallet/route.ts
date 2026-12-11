import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { ensureWallet } from "@/lib/wallet";
import { getSettings } from "@/lib/config";
import { isConfigured, testModeAllowed } from "@/lib/razorpay";

export const GET = route(async (req) => {
  const u = await requireUser(req);
  const w = await ensureWallet(u.id);
  const s = await getSettings();
  const entries = await db.select().from(schema.ledger).where(eq(schema.ledger.walletId, w.id)).orderBy(desc(schema.ledger.createdAt)).limit(100);
  const holds = await db.select().from(schema.pendingEarnings).where(eq(schema.pendingEarnings.walletId, w.id)).orderBy(desc(schema.pendingEarnings.createdAt)).limit(50);
  const withdrawals = await db.select().from(schema.withdrawals).where(eq(schema.withdrawals.userId, u.id)).orderBy(desc(schema.withdrawals.createdAt)).limit(20);
  return ok({
    wallet: { balance: w.balance, pending: w.pending }, entries, holds, withdrawals,
    payments: { razorpay: isConfigured(), testMode: !isConfigured() && testModeAllowed(), keyId: process.env.RAZORPAY_KEY_ID || null },
    rules: { gstPct: s.gstPct, tdsPct: s.tdsPct, minWithdrawal: s.minWithdrawal, holdDays: s.earningHoldDays },
  });
});
