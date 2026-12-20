import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaffApi } from "@/lib/staffAuth";
import { OTP_TABLE_WARNING_AT, recentWrongCodes, refreshTables } from "@/lib/tableFlow";
import { takeDuelPrize } from "@/lib/duel";

/**
 * The floor: every table with its code, whether it's booked, and the orders on
 * its current bill. For waiters and managers only (the kitchen never sees codes).
 * A fixed number of queries, however many tables there are.
 */
export async function GET() {
  const auth = await requireStaffApi(["WAITER", "MANAGER"]);
  if (!auth.ok) return auth.response;

  try {
    const restaurantId = auth.staff.restaurantId;
    const states = await refreshTables(restaurantId);

    const [restaurant, tables, orders, phones] = await Promise.all([
      prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { idleUnlockMinutes: true } }),
      prisma.table.findMany({
        where: { restaurantId, isActive: true },
        orderBy: { tableNumber: "asc" },
        select: { id: true, tableNumber: true, zone: true, seats: true },
      }),
      prisma.order.findMany({
        where: { restaurantId, paidAt: null, status: { not: "CANCELLED" } },
        orderBy: { createdAt: "asc" },
        include: { items: { select: { id: true, itemName: true, quantity: true } } },
      }),
      prisma.tableSession.groupBy({
        by: ["tableId"],
        where: { status: "ACTIVE", table: { restaurantId } },
        _count: { _all: true },
      }),
    ]);

    const wrongCodes = await recentWrongCodes(tables.map((t) => t.id));
    const phonesByTable = new Map(phones.map((p) => [p.tableId, p._count._all]));
    const ordersByTable = new Map<string, typeof orders>();
    for (const o of orders) {
      const list = ordersByTable.get(o.tableId) ?? [];
      list.push(o);
      ordersByTable.set(o.tableId, list);
    }

    // Arcade duel prize each table will get when its bill is closed (same rule as closing)
    const prizes = new Map<string, number>();
    for (const [tableId, bill] of ordersByTable) {
      const served = bill.filter((o) => o.status === "SERVED");
      if (served.length === 0) continue;
      const subtotal = served.reduce((s, o) => s + o.totalPoisha, 0);
      const since = new Date(Math.min(...served.map((o) => o.createdAt.getTime())));
      const prize = await takeDuelPrize(prisma, tableId, subtotal, since);
      if (prize) prizes.set(tableId, prize.discountPoisha);
    }

    const floor = tables.map((t) => {
      const state = states.get(t.id);
      const bill = ordersByTable.get(t.id) ?? [];
      const wrong = wrongCodes.get(t.id) ?? 0;
      return {
        /** Arcade duel prize to take off when the bill is closed */
        duelDiscountPoisha: prizes.get(t.id) ?? 0,
        ...t,
        otp: state?.otpCode ?? null,
        booked: state?.booked ?? false,
        otpRotatesAt: state?.otpRotatesAt?.toISOString() ?? null,
        phonesSignedIn: phonesByTable.get(t.id) ?? 0,
        wrongCodes: wrong,
        codeWarning: wrong >= OTP_TABLE_WARNING_AT,
        totalPoisha: bill.reduce((s, o) => s + o.totalPoisha, 0),
        orders: bill.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          status: o.status,
          guestName: o.guestAlias,
          guestPhone: o.guestPhone,
          totalPoisha: o.totalPoisha,
          notes: o.notes,
          createdAt: o.createdAt.toISOString(),
          items: o.items,
        })),
      };
    });

    return NextResponse.json({
      idleUnlockMinutes: restaurant?.idleUnlockMinutes ?? 10,
      tables: floor,
    });
  } catch (error) {
    console.error("GET /api/staff/floor error:", error);
    return NextResponse.json({ error: "Failed to load the floor." }, { status: 500 });
  }
}
