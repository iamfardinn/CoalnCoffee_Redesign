import { NextResponse } from "next/server";
import { requireStaffApi } from "@/lib/staffAuth";
import { prisma } from "@/lib/prisma";
import { OPEN_ORDER_STATUSES, refreshTables } from "@/lib/tableFlow";
import { getActiveStationLoads } from "@/lib/eta";
import { dhakaDayKey, startOfDhakaDay } from "@/lib/time";

export async function GET() {
  const auth = await requireStaffApi(["MANAGER"]);
  if (!auth.ok) return auth.response;

  try {
    const restaurant = await prisma.restaurant.findUnique({ where: { id: auth.staff.restaurantId } });
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found." }, { status: 404 });
    }
    const restaurantId = restaurant.id;
    const tableStates = await refreshTables(restaurantId);
    const todayStart = startOfDhakaDay();

    const [tables, menuItems, recentOrders, openOrders, stationLoads, todayScores, todayPayments] = await Promise.all([
      prisma.table.findMany({
        where: { restaurantId },
        orderBy: { tableNumber: "asc" },
        include: {
          sessions: { where: { status: "ACTIVE", expiresAt: { gt: new Date() } }, select: { id: true } },
          _count: { select: { orders: true } },
        },
      }),
      prisma.menuItem.findMany({ where: { restaurantId }, orderBy: [{ category: "asc" }, { sortOrder: "asc" }] }),
      prisma.order.findMany({
        where: { restaurantId },
        orderBy: { createdAt: "desc" },
        take: 25,
        include: { table: { select: { tableNumber: true } }, items: { select: { quantity: true } } },
      }),
      prisma.order.count({ where: { restaurantId, status: { in: [...OPEN_ORDER_STATUSES] } } }),
      getActiveStationLoads(restaurantId),
      prisma.arcadeScore.findMany({
        where: { restaurantId, dayKey: dhakaDayKey() },
        orderBy: { score: "desc" },
        take: 8,
      }),
      // Revenue = bills actually paid today (Dhaka time), not orders merely placed
      prisma.payment.findMany({
        where: { restaurantId, createdAt: { gte: todayStart } },
        select: { amountPoisha: true, method: true },
      }),
    ]);

    const paidByMethod: Record<string, number> = {};
    for (const p of todayPayments) paidByMethod[p.method] = (paidByMethod[p.method] ?? 0) + p.amountPoisha;

    return NextResponse.json({
      restaurant: {
        id: restaurantId,
        name: restaurant.name,
        tagline: restaurant.tagline,
        rushMode: restaurant.rushMode,
        idleUnlockMinutes: restaurant.idleUnlockMinutes,
        duelDiscountPercent: restaurant.duelDiscountPercent,
        duelDiscountMaxPoisha: restaurant.duelDiscountMaxPoisha,
      },
      metrics: {
        activeOrdersCount: openOrders,
        todayRevenuePoisha: todayPayments.reduce((s, p) => s + p.amountPoisha, 0),
        todayBills: todayPayments.length,
        paidByMethod,
        outOfStockCount: menuItems.filter((m) => !m.isAvailable || m.soldOut).length,
        activeSessionsCount: tables.reduce((acc, t) => acc + t.sessions.length, 0),
      },
      stationLoads,
      tables: tables.map((t) => ({
        id: t.id,
        tableNumber: t.tableNumber,
        qrSlug: t.qrSlug,
        seats: t.seats,
        zone: t.zone,
        isActive: t.isActive,
        isBooked: tableStates.get(t.id)?.booked ?? false,
        otp: tableStates.get(t.id)?.otpCode ?? null,
        totalOrders: t._count.orders,
      })),
      menuItems,
      recentOrders: recentOrders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        totalPoisha: o.totalPoisha,
        paid: o.paidAt !== null,
        estimatedMinutes: o.estimatedMinutes,
        tableNumber: o.table.tableNumber,
        createdAt: o.createdAt.toISOString(),
        itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
      })),
      todayScores,
    });
  } catch (error) {
    console.error("GET /api/admin/overview error:", error);
    return NextResponse.json({ error: "Failed to load admin data." }, { status: 500 });
  }
}
