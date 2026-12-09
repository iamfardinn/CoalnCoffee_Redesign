import { NextResponse } from "next/server";
import { requireStaffApi } from "@/lib/staffAuth";
import { prisma } from "@/lib/prisma";
import { OPEN_ORDER_STATUSES, refreshTable } from "@/lib/tableFlow";
import { getActiveStationLoads } from "@/lib/eta";

export async function GET() {
  const auth = await requireStaffApi(["MANAGER"]);
  if (!auth.ok) return auth.response;

  try {
    const restaurant = await prisma.restaurant.findUnique({ where: { id: auth.staff.restaurantId } });
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found." }, { status: 404 });
    }

    const rawTables = await prisma.table.findMany({
      where: { restaurantId: restaurant.id },
      select: { id: true },
    });
    const tableStates = new Map(
      await Promise.all(rawTables.map(async (t) => [t.id, await refreshTable(t.id)] as const))
    );

    const [tables, menuItems, recentOrders, stationLoads, todayScores] = await Promise.all([
      prisma.table.findMany({
        where: { restaurantId: restaurant.id },
        orderBy: { tableNumber: "asc" },
        include: {
          sessions: {
            where: { status: "ACTIVE", expiresAt: { gt: new Date() } },
            orderBy: { createdAt: "desc" },
            select: { id: true },
          },
          _count: { select: { orders: true } },
        },
      }),
      prisma.menuItem.findMany({
        where: { restaurantId: restaurant.id },
        orderBy: [{ category: "asc" }, { sortOrder: "asc" }],
      }),
      prisma.order.findMany({
        where: { restaurantId: restaurant.id },
        orderBy: { createdAt: "desc" },
        take: 25,
        include: {
          table: { select: { tableNumber: true } },
          items: true,
        },
      }),
      getActiveStationLoads(restaurant.id),
      prisma.arcadeScore.findMany({
        where: {
          restaurantId: restaurant.id,
          dayKey: new Date().toISOString().slice(0, 10),
        },
        orderBy: { score: "desc" },
        take: 8,
      }),
    ]);

    const activeOrdersCount = recentOrders.filter((o) =>
      OPEN_ORDER_STATUSES.includes(o.status as (typeof OPEN_ORDER_STATUSES)[number])
    ).length;
    const totalRevenue = recentOrders
      .filter((o) => o.status !== "CANCELLED")
      .reduce((acc, o) => acc + o.totalAmount, 0);
    const outOfStockCount = menuItems.filter(
      (m) => !m.isAvailable || (m.stockQuantity !== null && m.stockQuantity <= 0)
    ).length;
    const activeSessionsCount = tables.reduce(
      (acc, t) => acc + t.sessions.length,
      0
    );

    return NextResponse.json({
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        tagline: restaurant.tagline,
        rushMode: restaurant.rushMode,
        idleUnlockMinutes: restaurant.idleUnlockMinutes,
      },
      metrics: {
        activeOrdersCount,
        totalRevenue: Math.round(totalRevenue * 100) / 100,
        outOfStockCount,
        activeSessionsCount,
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
        totalAmount: o.totalAmount,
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
