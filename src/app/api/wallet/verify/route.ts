import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { route, ok, body, bad } from "@/lib/http";
import { requireUser } from "@/lib/auth";
import { creditPayment } from "@/lib/payments";
import { verifyPaymentSignature, isConfigured } from "@/lib/razorpay";

// Called by the checkout after Razorpay returns. The webhook does the same thing, so either can arrive first.
export const POST = route(async (req) => {
  const u = await requireUser(req);
  if (!isConfigured()) throw bad("Payments aren't set up.");
  const d = await body(req, z.object({ orderId: z.string(), paymentId: z.string(), signature: z.string() }));
  if (!verifyPaymentSignature(d.orderId, d.paymentId, d.signature)) throw bad("Payment signature didn't verify.");
  const p = await db.query.payments.findFirst({ where: and(eq(schema.payments.providerOrderId, d.orderId), eq(schema.payments.userId, u.id)) });
  if (!p) throw bad("Unknown payment.");
  await creditPayment(p.id, d.paymentId);
  return ok({ ok: true, credited: p.amount });
});
