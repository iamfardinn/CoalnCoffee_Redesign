import crypto from "node:crypto";
import { prisma } from "./prisma";
import { emitCafeEvent } from "./events";
import { DEFAULT_IDLE_UNLOCK_MINUTES } from "./security";
import type { StaffRole } from "./staffAuth";

/**
 * Table and order rules.
 *
 * Table OTP
 *  - Every table always has a 4-digit OTP. Only waiters and managers see it.
 *  - A guest types it in with their first order. That books the table.
 *  - A booked table keeps its OTP until a waiter or manager closes the bill;
 *    then the table is free again with a brand-new OTP.
 *  - A free table (nothing ordered, or everything cancelled) gets a new OTP once
 *    nobody has used it for the manager's idle window, so a code that was given
 *    out but never used stops working.
 *
 * Order progress
 *  PENDING  ─waiter confirms the table→  CONFIRMED  ─kitchen→  PREPARING
 *  ─kitchen→  READY  ─waiter→  SERVED.  Managers can do every step.
 */

export const ORDER_STATUSES = ["PENDING", "CONFIRMED", "PREPARING", "READY", "SERVED", "CANCELLED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Orders that are still moving through the restaurant. */
export const OPEN_ORDER_STATUSES: OrderStatus[] = ["PENDING", "CONFIRMED", "PREPARING", "READY"];

/** Who may move an order from one status to the next. */
const TRANSITIONS: Partial<Record<OrderStatus, Partial<Record<OrderStatus, StaffRole[]>>>> = {
  PENDING: { CONFIRMED: ["WAITER", "MANAGER"], CANCELLED: ["WAITER", "MANAGER"] },
  CONFIRMED: { PREPARING: ["KITCHEN", "MANAGER"], CANCELLED: ["KITCHEN", "MANAGER"] },
  PREPARING: { READY: ["KITCHEN", "MANAGER"], CANCELLED: ["KITCHEN", "MANAGER"] },
  READY: { SERVED: ["WAITER", "MANAGER"] },
};

export function canTransition(from: string, to: string, role: StaffRole): boolean {
  const allowed = TRANSITIONS[from as OrderStatus]?.[to as OrderStatus];
  return Boolean(allowed?.includes(role));
}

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

/** Give the table a fresh OTP. Phones that entered the old one must enter the new one to order. */
async function issueOtp(tableId: string, previous: string | null) {
  const otpCode = newOtp(previous);
  await prisma.$transaction([
    prisma.table.update({ where: { id: tableId }, data: { otpCode, otpIssuedAt: new Date() } }),
    prisma.tableSession.updateMany({
      where: { tableId, status: "ACTIVE", isPresenceVerified: true },
      data: { isPresenceVerified: false, verificationMethod: null },
    }),
  ]);
  emitCafeEvent({ type: "table:updated", tableId });
  return otpCode;
}

/**
 * Apply the OTP rules to one table and return its current state.
 * Called whenever a guest or staff screen looks at the table, so no background job is needed.
 */
export async function refreshTable(tableId: string) {
  const table = await prisma.table.findUnique({
    where: { id: tableId },
    select: {
      otpCode: true,
      otpIssuedAt: true,
      restaurant: { select: { idleUnlockMinutes: true } },
    },
  });
  if (!table) return null;

  const idleMs = (table.restaurant.idleUnlockMinutes ?? DEFAULT_IDLE_UNLOCK_MINUTES) * 60_000;
  const booked = await tableIsBooked(tableId);

  if (!table.otpCode) {
    const otpCode = await issueOtp(tableId, null);
    return { otpCode, booked, otpRotatesAt: booked ? null : new Date(Date.now() + idleMs) };
  }
  if (booked) return { otpCode: table.otpCode, booked, otpRotatesAt: null };

  // Free table: the code lives while someone is using it (a guest browsing, an order just cancelled)
  const [lastGuest, lastOrder] = await Promise.all([
    prisma.tableSession.findFirst({
      where: { tableId, status: "ACTIVE" },
      orderBy: { lastActivityAt: "desc" },
      select: { lastActivityAt: true },
    }),
    prisma.order.findFirst({
      where: { tableId },
      orderBy: { updatedAt: "desc" },
      select: { updatedAt: true },
    }),
  ]);
  const lastUse = Math.max(
    table.otpIssuedAt?.getTime() ?? 0,
    lastGuest?.lastActivityAt.getTime() ?? 0,
    lastOrder?.updatedAt.getTime() ?? 0
  );

  if (Date.now() - lastUse >= idleMs) {
    const otpCode = await issueOtp(tableId, table.otpCode);
    return { otpCode, booked: false, otpRotatesAt: new Date(Date.now() + idleMs) };
  }
  return { otpCode: table.otpCode, booked: false, otpRotatesAt: new Date(lastUse + idleMs) };
}

/**
 * Close the bill: every order on it is marked paid, the guests' phones are
 * signed out, and the table gets a new OTP for the next guests.
 */
export async function closeTableBill(tableId: string) {
  const open = await prisma.order.count({
    where: { ...billOrdersWhere(tableId), status: { in: OPEN_ORDER_STATUSES } },
  });
  if (open > 0) return { ok: false as const, openOrders: open };

  const table = await prisma.table.findUnique({ where: { id: tableId }, select: { otpCode: true } });
  const sessions = await prisma.tableSession.findMany({
    where: { tableId, status: "ACTIVE" },
    select: { id: true },
  });

  const now = new Date();
  const paid = await prisma.order.updateMany({ where: billOrdersWhere(tableId), data: { paidAt: now } });
  await prisma.tableSession.updateMany({
    where: { tableId, status: "ACTIVE" },
    data: { status: "REVOKED" },
  });
  await issueOtp(tableId, table?.otpCode ?? null);

  for (const s of sessions) {
    emitCafeEvent({ type: "session:revoked", sessionId: s.id, tableId });
  }
  return { ok: true as const, paidOrders: paid.count };
}
