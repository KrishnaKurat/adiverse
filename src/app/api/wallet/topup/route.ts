import { z } from "zod";
import { db, schema } from "@/db";
import { route, ok, body, bad } from "@/lib/http";
import { requireUser, audit } from "@/lib/auth";
import { ensureWallet, post } from "@/lib/wallet";
import { getSettings } from "@/lib/config";
import { createOrder, isConfigured, testModeAllowed } from "@/lib/razorpay";
import { rateLimit } from "@/lib/redis";

export const POST = route(async (req) => {
  const u = await requireUser(req);
  await rateLimit(`topup:${u.id}`, 20, 3600);
  const d = await body(req, z.object({ amount: z.number().min(100, "minimum top-up is ₹100").max(500000) }));
  const s = await getSettings();
  const amount = Math.round(d.amount * 100);
  const gst = Math.round((amount * s.gstPct) / 100);

  if (isConfigured()) {
    const order = await createOrder(amount + gst, `topup_${u.id.slice(0, 20)}_${Date.now()}`);
    await db.insert(schema.payments).values({ userId: u.id, provider: "RAZORPAY", providerOrderId: order.id, amount, gst, total: amount + gst });
    return ok({ mode: "razorpay", orderId: order.id, keyId: process.env.RAZORPAY_KEY_ID, total: amount + gst, amount, gst, name: u.name, email: u.email });
  }
  if (!testModeAllowed()) throw bad("Payments aren't set up yet. Add Razorpay keys to enable wallet top-ups.");

  // Development-only test credit. Clearly labelled; disabled in production builds.
  const [p] = await db.insert(schema.payments).values({ userId: u.id, provider: "TEST", amount, gst, total: amount + gst, status: "PAID" }).returning();
  await db.transaction(async (tx) => {
    const w = await ensureWallet(u.id, tx);
    await post(tx, w.id, amount, "TOPUP", "Test-mode top-up (no real money)", { type: "payment", id: p.id });
  });
  await audit(u.id, "wallet.test_topup", p.id, { amount });
  return ok({ mode: "test", credited: amount });
});

