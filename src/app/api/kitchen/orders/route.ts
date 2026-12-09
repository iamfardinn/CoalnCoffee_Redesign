import { NextResponse } from "next/server";
import { requireStaffApi } from "@/lib/staffAuth";
import { prisma } from "@/lib/prisma";
import { getActiveStationLoads } from "@/lib/eta";


export async function GET() {
  const auth = await requireStaffApi(["MANAGER", "KITCHEN"]);
  if (!auth.ok) return auth.response;

  try {
    const restaurant = await prisma.restaurant.findUnique({ where: { id: auth.staff.restaurantId } });
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not configured." }, { status: 404 });
    }

    const since = new Date(Date.now() - 4 * 60 * 60 * 1000);
    const [orders, menuItems, stationLoads] = await Promise.all([
      prisma.order.findMany({
        // The kitchen only sees orders a waiter has confirmed
        where: {
          restaurantId: restaurant.id,
          confirmedAt: { not: null },
          OR: [
            { status: { in: ["CONFIRMED", "PREPARING", "READY"] } },
            { createdAt: { gte: since } },
          ],
        },
        include: {
          items: true,
          table: {
            select: { tableNumber: true, zone: true, qrSlug: true },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
      prisma.menuItem.findMany({
        where: { restaurantId: restaurant.id },
        orderBy: [{ category: "asc" }, { sortOrder: "asc" }],
        select: {
          id: true,
          name: true,
          category: true,
          emoji: true,
          station: true,
          prepType: true,
          basePrepMinutes: true,
          stockQuantity: true,
          isAvailable: true,
          soldOut: true,
        },
      }),
      getActiveStationLoads(restaurant.id),
    ]);

    return NextResponse.json({
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        rushMode: restaurant.rushMode,
      },
      stationLoads,
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        estimatedMinutes: o.estimatedMinutes,
        estimatedReadyAt: o.estimatedReadyAt.toISOString(),
        totalPoisha: o.totalPoisha,
        confirmedAt: o.confirmedAt?.toISOString() ?? null,
        notes: o.notes,
        guestAlias: o.guestAlias,
        tableNumber: o.table.tableNumber,
        zone: o.table.zone,
        createdAt: o.createdAt.toISOString(),
        updatedAt: o.updatedAt.toISOString(),
        items: o.items,
      })),
      menuItems,
    });
  } catch (error) {
    console.error("GET /api/kitchen/orders error:", error);
    return NextResponse.json({ error: "Failed to load kitchen queue." }, { status: 500 });
  }
}
