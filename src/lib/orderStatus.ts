/**
 * Order statuses and who may move an order between them.
 * Client-safe (no Prisma import), so guest, waiter and kitchen screens share
 * the same lists as the server.
 *
 *  PENDING  ─waiter confirms the table→  CONFIRMED  ─kitchen→  PREPARING
 *  ─kitchen→  READY  ─waiter→  SERVED.  Managers can do every step.
 */

export const ORDER_STATUSES = ["PENDING", "CONFIRMED", "PREPARING", "READY", "SERVED", "CANCELLED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Orders that are still moving through the restaurant. */
export const OPEN_ORDER_STATUSES: readonly OrderStatus[] = ["PENDING", "CONFIRMED", "PREPARING", "READY"];

/** Orders the kitchen is working on (they hold stock and add station load). */
export const COOKING_STATUSES: readonly OrderStatus[] = ["CONFIRMED", "PREPARING"];

export const STAFF_ROLES = ["MANAGER", "WAITER", "KITCHEN"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/** Who may move an order from one status to the next. */
const TRANSITIONS: Partial<Record<OrderStatus, Partial<Record<OrderStatus, readonly StaffRole[]>>>> = {
  PENDING: { CONFIRMED: ["WAITER", "MANAGER"], CANCELLED: ["WAITER", "MANAGER"] },
  CONFIRMED: { PREPARING: ["KITCHEN", "MANAGER"], CANCELLED: ["KITCHEN", "MANAGER"] },
  PREPARING: { READY: ["KITCHEN", "MANAGER"], CANCELLED: ["KITCHEN", "MANAGER"] },
  READY: { SERVED: ["WAITER", "MANAGER"] },
};

export function canTransition(from: string, to: string, role: StaffRole): boolean {
  const allowed = TRANSITIONS[from as OrderStatus]?.[to as OrderStatus];
  return Boolean(allowed?.includes(role));
}

export function isOpenStatus(status: string): boolean {
  return (OPEN_ORDER_STATUSES as readonly string[]).includes(status);
}

export const PAYMENT_METHODS = ["CASH", "CARD", "BKASH"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: "Cash",
  CARD: "Card",
  BKASH: "bKash",
};
