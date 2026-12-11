import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { verifyWebhook } from "@/lib/razorpay";
import { creditPayment } from "@/lib/payments";

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhook(raw, req.headers.get("x-razorpay-signature") ?? "")) return new Response("bad signature", { status: 400 });
  const evt = JSON.parse(raw);
  const pay = evt?.payload?.payment?.entity;
  if (pay?.order_id) {
    const p = await db.query.payments.findFirst({ where: eq(schema.payments.providerOrderId, pay.order_id) });
    if (p) {
      if (evt.event === "payment.captured" || evt.event === "order.paid") await creditPayment(p.id, pay.id);
      if (evt.event === "payment.failed" && p.status === "CREATED") await db.update(schema.payments).set({ status: "FAILED" }).where(eq(schema.payments.id, p.id));
    }
  }
  return new Response("ok");
}
