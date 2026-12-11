// Wallet ledger. Every balance change writes a LedgerEntry inside a transaction that locks the wallet row,
// so balances can never drift from their history.
import { and, eq, lte, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { bad } from "./http";

type LType = (typeof schema.ledgerType.enumValues)[number];
const W = schema.wallets;

export async function ensureWallet(userId: string, tx: Tx | typeof db = db) {
  const existing = await tx.query.wallets.findFirst({ where: eq(W.userId, userId) });
  if (existing) return existing;
  const [w] = await tx.insert(W).values({ userId }).onConflictDoNothing().returning();
  return w ?? (await tx.query.wallets.findFirst({ where: eq(W.userId, userId) }))!;
}
export async function platformWallet(tx: Tx | typeof db = db) {
  const w = await tx.query.wallets.findFirst({ where: eq(W.kind, "PLATFORM") });
  if (w) return w;
  const [n] = await tx.insert(W).values({ kind: "PLATFORM" }).returning();
  return n;
}

async function lock(tx: Tx, walletId: string) {
  const r = await tx.execute(sql`select id, balance, pending from wallets where id = ${walletId} for update`);
  const row = r.rows[0] as { balance: number; pending: number } | undefined;
  if (!row) throw bad("Wallet not found.");
  return row;
}

/** Move money in (+) or out (−) of a wallet's available balance. Fails if it would go negative. */
export async function post(tx: Tx, walletId: string, amount: number, type: LType, description: string, ref?: { type: string; id: string }) {
  if (!Number.isInteger(amount) || amount === 0) return;
  const row = await lock(tx, walletId);
  const next = row.balance + amount;
  if (next < 0) throw bad("Insufficient wallet balance.");
  await tx.update(W).set({ balance: next }).where(eq(W.id, walletId));
  await tx.insert(schema.ledger).values({ walletId, type, amount, balanceAfter: next, description, refType: ref?.type, refId: ref?.id });
}

/** Earnings that wait in a review hold before they can be withdrawn. */
export async function addPending(tx: Tx, walletId: string, amount: number, type: LType, description: string, releaseAt: Date, ref?: { type: string; id: string }) {
  if (amount <= 0) return;
  await lock(tx, walletId);
  await tx.update(W).set({ pending: sql`${W.pending} + ${amount}` }).where(eq(W.id, walletId));
  await tx.insert(schema.pendingEarnings).values({ walletId, amount, type, description, releaseAt, refType: ref?.type, refId: ref?.id });
}

/** Moves matured pending earnings into available balance. Run by the settlement job. */
export async function releaseMatured() {
  const due = await db.select().from(schema.pendingEarnings)
    .where(and(eq(schema.pendingEarnings.released, false), eq(schema.pendingEarnings.voided, false), lte(schema.pendingEarnings.releaseAt, new Date())))
    .limit(500);
  for (const p of due) {
    await db.transaction(async (tx) => {
      await lock(tx, p.walletId);
      await tx.update(W).set({ pending: sql`${W.pending} - ${p.amount}` }).where(eq(W.id, p.walletId));
      await tx.update(schema.pendingEarnings).set({ released: true }).where(eq(schema.pendingEarnings.id, p.id));
      await post(tx, p.walletId, p.amount, p.type, p.description, p.refType && p.refId ? { type: p.refType, id: p.refId } : undefined);
    });
  }
  return due.length;
}
