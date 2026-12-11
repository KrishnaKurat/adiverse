import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ensureWallet, post } from "./wallet";

/** Idempotent: credits a payment exactly once even if verify and webhook both fire. */
export async function creditPayment(paymentRowId: string, providerPaymentId: string) {
  await db.transaction(async (tx) => {
    const r = await tx.execute(sql`select * from payments where id = ${paymentRowId} for update`);
    const p = r.rows[0] as { status: string; user_id: string; amount: number } | undefined;
    if (!p || p.status === "PAID") return;
    await tx.update(schema.payments).set({ status: "PAID", providerPaymentId }).where(and(eq(schema.payments.id, paymentRowId)));
    const w = await ensureWallet(p.user_id, tx);
    await post(tx, w.id, p.amount, "TOPUP", "Wallet top-up via Razorpay", { type: "payment", id: paymentRowId });
  });
}
