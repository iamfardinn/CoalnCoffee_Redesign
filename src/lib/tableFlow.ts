import crypto from "node:crypto";
import { prisma } from "./prisma";
import { emitCafeEvent } from "./events";
import { store } from "./redis";
import { DEFAULT_IDLE_UNLOCK_MINUTES, OTP_LOCKOUT } from "./security";
import { OPEN_ORDER_STATUSES, type PaymentMethod } from "./orderStatus";
import { takeDuelPrize } from "./duel";

export { ORDER_STATUSES, OPEN_ORDER_STATUSES, canTransition, type OrderStatus } from "./orderStatus";

/**
 * Table rules.
 *
 * Table code (OTP)
 *  - Every table always has a 4-digit code. Only waiters and managers see it.
 *  - A guest types it in with their first order. That books the table.
 *  - A booked table keeps its code until a waiter or manager closes the bill;
 *    then the table is free again with a brand-new code.
 *  - A free table (nothing ordered, or everything cancelled) gets a new code once
 *    nobody has used it for the manager's idle window, so a code that was given
 *    out but never used stops working.
 *  - One phone gets 3 tries. The 3rd wrong code signs that phone out and the
 *    waiter's floor board shows a warning on the table.
 */

/** Wrong table codes one phone may enter before it is signed out. */
export const OTP_TRIES_PER_PHONE = 3;
/** Code tries (right or wrong) from one network before it must wait. */
export const OTP_TRIES_PER_IP = 40;
export const OTP_FAIL_WINDOW_SECONDS = 15 * 60;
/** Wrong codes at one table that make the floor board show a warning. */
export const OTP_TABLE_WARNING_AT = 3;

const phoneFailKey = (sessionId: string) => `otp-fail:s:${sessionId}`;
const tableFailKey = (tableId: string) => `otp-fail:t:${tableId}`;
const ipTryKey = (ip: string) => `otp-try:ip:${ip}`;

/** Orders on the table's current bill (not cancelled, not yet paid). */
export function billOrdersWhere(tableId: string) {
  return { tableId, paidAt: null, status: { not: "CANCELLED" } };
}

export async function tableIsBooked(tableId: string): Promise<boolean> {
  return (await prisma.order.count({ where: billOrdersWhere(tableId) })) > 0;
}

function newOtp(previous: string | null): string {
  let code = String(crypto.randomInt(1000, 10000));
  while (code === previous) code = String(crypto.randomInt(1000, 10000));
  return code;
}

/**
 * Give the table a fresh code, but only if it still has `previous`
 * (compare-and-set). When two screens notice an idle table at the same moment,
 * only one rotation wins, and the other reads the winner's code back.
 * Phones that entered the old code must enter the new one to order.
 */
async function issueOtp(tableId: string, restaurantId: string, previous: string | null): Promise<string> {
  const otpCode = newOtp(previous);
  const won = await prisma.$transaction(async (tx) => {
    const updated = await tx.table.updateMany({
      where: { id: tableId, otpCode: previous },
      data: { otpCode, otpIssuedAt: new Date() },
    });
    if (updated.count === 0) return false;
    await tx.tableSession.updateMany({
      where: { tableId, status: "ACTIVE", isPresenceVerified: true },
      data: { isPresenceVerified: false, verificationMethod: null },
    });
    return true;
  });
  if (!won) {
    const current = await prisma.table.findUnique({ where: { id: tableId }, select: { otpCode: true } });
    return current?.otpCode ?? otpCode;
  }
  await store.del(tableFailKey(tableId));
  emitCafeEvent({ type: "table:updated", restaurantId, tableId });
  return otpCode;
}

export interface TableState {
  otpCode: string;
  booked: boolean;
  /** When a free table's code will change if nobody uses it; null while booked */
  otpRotatesAt: Date | null;
}

/**
 * Apply the code rules to every table of a restaurant (or just one) and return
 * their current state. Called whenever a guest or staff screen looks at a
 * table, so no background job is needed. Uses a fixed number of queries,
 * however many tables there are.
 */
export async function refreshTables(restaurantId: string, onlyTableId?: string): Promise<Map<string, TableState>> {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { idleUnlockMinutes: true },
  });
  const idleMs = (restaurant?.idleUnlockMinutes ?? DEFAULT_IDLE_UNLOCK_MINUTES) * 60_000;
  const since = new Date(Date.now() - idleMs);
  const tableFilter = onlyTableId ? { tableId: onlyTableId } : {};

  const [tables, booked, recentGuests, recentOrders] = await Promise.all([
    prisma.table.findMany({
      where: { restaurantId, ...(onlyTableId ? { id: onlyTableId } : {}) },
      select: { id: true, otpCode: true, otpIssuedAt: true },
    }),
    prisma.order.groupBy({
      by: ["tableId"],
      where: { restaurantId, paidAt: null, status: { not: "CANCELLED" }, ...tableFilter },
      _count: { _all: true },
    }),
    prisma.tableSession.groupBy({
      by: ["tableId"],
      where: { status: "ACTIVE", lastActivityAt: { gte: since }, table: { restaurantId }, ...tableFilter },
      _max: { lastActivityAt: true },
    }),
    prisma.order.groupBy({
      by: ["tableId"],
      where: { restaurantId, updatedAt: { gte: since }, ...tableFilter },
      _max: { updatedAt: true },
    }),
  ]);

  const bookedSet = new Set(booked.map((b) => b.tableId));
  const lastGuest = new Map(recentGuests.map((g) => [g.tableId, g._max.lastActivityAt?.getTime() ?? 0]));
  const lastOrder = new Map(recentOrders.map((o) => [o.tableId, o._max.updatedAt?.getTime() ?? 0]));

  const out = new Map<string, TableState>();
  for (const table of tables) {
    const isBooked = bookedSet.has(table.id);
    if (!table.otpCode) {
      const otpCode = await issueOtp(table.id, restaurantId, null);
      out.set(table.id, { otpCode, booked: isBooked, otpRotatesAt: isBooked ? null : new Date(Date.now() + idleMs) });
      continue;
    }
    if (isBooked) {
      out.set(table.id, { otpCode: table.otpCode, booked: true, otpRotatesAt: null });
      continue;
    }
    // Free table: the code lives while someone is using it (a guest browsing, an order just cancelled)
    const lastUse = Math.max(
      table.otpIssuedAt?.getTime() ?? 0,
      lastGuest.get(table.id) ?? 0,
      lastOrder.get(table.id) ?? 0
    );
    if (Date.now() - lastUse >= idleMs) {
      const otpCode = await issueOtp(table.id, restaurantId, table.otpCode);
      out.set(table.id, { otpCode, booked: false, otpRotatesAt: new Date(Date.now() + idleMs) });
    } else {
      out.set(table.id, { otpCode: table.otpCode, booked: false, otpRotatesAt: new Date(lastUse + idleMs) });
    }
  }
  return out;
}

/** refreshTables() for a single table. */
export async function refreshTable(tableId: string): Promise<TableState | null> {
  const table = await prisma.table.findUnique({ where: { id: tableId }, select: { restaurantId: true } });
  if (!table) return null;
  return (await refreshTables(table.restaurantId, tableId)).get(tableId) ?? null;
}

function sameCode(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export type OtpCheck =
  | { result: "OK" }
  | { result: "WRONG"; triesLeft: number }
  | { result: "LOCKED" }
  | { result: "NETWORK_LIMIT" };

/**
 * Check a table code typed by a guest.
 *
 * Each try is counted (atomically) BEFORE the code is compared, so firing many
 * guesses at once can never get more than OTP_TRIES_PER_PHONE compares. The
 * 3rd wrong code signs the phone out and warns the waiter.
 */
export async function checkTableOtp(
  session: { id: string; tableId: string; restaurantId: string },
  entered: string,
  ip: string
): Promise<OtpCheck> {
  const networkTries = await store.incrWithExpiry(ipTryKey(ip), OTP_FAIL_WINDOW_SECONDS);
  if (networkTries > OTP_TRIES_PER_IP) return { result: "NETWORK_LIMIT" };

  const attempt = await store.incrWithExpiry(phoneFailKey(session.id), OTP_FAIL_WINDOW_SECONDS);
  if (attempt > OTP_TRIES_PER_PHONE) {
    await lockOutPhone(session);
    return { result: "LOCKED" };
  }

  const state = await refreshTable(session.tableId);
  if (state && sameCode(entered, state.otpCode)) {
    await store.del(phoneFailKey(session.id));
    await prisma.tableSession.update({
      where: { id: session.id },
      data: { isPresenceVerified: true, verificationMethod: "TABLE_OTP" },
    });
    return { result: "OK" };
  }

  await store.incrWithExpiry(tableFailKey(session.tableId), OTP_FAIL_WINDOW_SECONDS);
  if (attempt >= OTP_TRIES_PER_PHONE) {
    await lockOutPhone(session);
    return { result: "LOCKED" };
  }
  emitCafeEvent({ type: "table:updated", restaurantId: session.restaurantId, tableId: session.tableId });
  return { result: "WRONG", triesLeft: OTP_TRIES_PER_PHONE - attempt };
}

async function lockOutPhone(session: { id: string; tableId: string; restaurantId: string }) {
  const revoked = await prisma.tableSession.updateMany({
    where: { id: session.id, status: "ACTIVE" },
    data: { status: "REVOKED", isPresenceVerified: false, verificationMethod: OTP_LOCKOUT },
  });
  if (revoked.count > 0) {
    emitCafeEvent({
      type: "session:revoked",
      restaurantId: session.restaurantId,
      sessionId: session.id,
      tableId: session.tableId,
    });
  }
  emitCafeEvent({ type: "table:updated", restaurantId: session.restaurantId, tableId: session.tableId });
}

/** Wrong table codes entered recently, per table, for the floor board warning. */
export async function recentWrongCodes(tableIds: string[]): Promise<Map<string, number>> {
  const counts = await Promise.all(tableIds.map((id) => store.get(tableFailKey(id))));
  return new Map(tableIds.map((id, i) => [id, Number(counts[i] ?? 0)]));
}

export type CloseBillResult =
  | {
      ok: true;
      paidOrders: number;
      /** What the guests pay, after any arcade duel prize */
      amountPoisha: number;
      discountPoisha: number;
      paymentId: string | null;
    }
  | { ok: false; reason: "NOT_FOUND" }
  | { ok: false; reason: "OPEN_ORDERS"; openOrders: number };

/**
 * Close the bill, all in one transaction: only SERVED orders are marked paid
 * (with one Payment row saying how much, how, and who closed it), the guests'
 * phones are signed out, and the table gets a new code for the next guests.
 * If anything changed underneath (an order moved, the code rotated), nothing
 * is saved and the waiter is asked to try again.
 */
export async function closeTableBill(
  tableId: string,
  closedBy: { staffId: string; restaurantId: string; method: PaymentMethod }
): Promise<CloseBillResult> {
  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const table = await tx.table.findFirst({
      where: { id: tableId, restaurantId: closedBy.restaurantId },
      select: { otpCode: true },
    });
    if (!table) return { ok: false as const, reason: "NOT_FOUND" as const };

    const open = await tx.order.count({
      where: { tableId, paidAt: null, status: { in: [...OPEN_ORDER_STATUSES] } },
    });
    if (open > 0) return { ok: false as const, reason: "OPEN_ORDERS" as const, openOrders: open };

    const served = await tx.order.findMany({
      where: { tableId, paidAt: null, status: "SERVED" },
      select: { id: true, totalPoisha: true, createdAt: true },
    });
    const subtotalPoisha = served.reduce((sum, o) => sum + o.totalPoisha, 0);

    let paymentId: string | null = null;
    let discountPoisha = 0;
    if (served.length > 0) {
      // An arcade duel won during this visit takes a prize off the bill (once)
      const visitStart = new Date(Math.min(...served.map((o) => o.createdAt.getTime())));
      const prize = await takeDuelPrize(tx, tableId, subtotalPoisha, visitStart);
      discountPoisha = prize?.discountPoisha ?? 0;

      const payment = await tx.payment.create({
        data: {
          restaurantId: closedBy.restaurantId,
          tableId,
          amountPoisha: subtotalPoisha - discountPoisha,
          discountPoisha,
          method: closedBy.method,
          staffId: closedBy.staffId,
        },
      });
      paymentId = payment.id;
      if (prize) {
        const used = await tx.arcadeDuel.updateMany({
          where: { id: prize.duelId, prizePaymentId: null },
          data: { prizePaymentId: payment.id },
        });
        if (used.count !== 1) throw new Error("BILL_CHANGED");
      }
      const paid = await tx.order.updateMany({
        where: { id: { in: served.map((o) => o.id) }, paidAt: null, status: "SERVED" },
        data: { paidAt: now, paymentId },
      });
      if (paid.count !== served.length) throw new Error("BILL_CHANGED");
    }

    const sessions = await tx.tableSession.findMany({
      where: { tableId, status: "ACTIVE" },
      select: { id: true },
    });
    await tx.tableSession.updateMany({ where: { tableId, status: "ACTIVE" }, data: { status: "REVOKED" } });

    const rotated = await tx.table.updateMany({
      where: { id: tableId, otpCode: table.otpCode },
      data: { otpCode: newOtp(table.otpCode), otpIssuedAt: now },
    });
    if (rotated.count !== 1) throw new Error("BILL_CHANGED");

    return {
      ok: true as const,
      paidOrders: served.length,
      amountPoisha: subtotalPoisha - discountPoisha,
      discountPoisha,
      paymentId,
      sessionIds: sessions.map((s) => s.id),
    };
  });

  if (!result.ok) return result;

  await store.del(tableFailKey(tableId));
  for (const sessionId of result.sessionIds) {
    emitCafeEvent({ type: "session:revoked", restaurantId: closedBy.restaurantId, sessionId, tableId });
  }
  emitCafeEvent({ type: "table:updated", restaurantId: closedBy.restaurantId, tableId });
  return {
    ok: true,
    paidOrders: result.paidOrders,
    amountPoisha: result.amountPoisha,
    discountPoisha: result.discountPoisha,
    paymentId: result.paymentId,
  };
}
