import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { computeCartOrderEta, getActiveStationLoads } from "@/lib/eta";
import { getDefaultRestaurant } from "@/lib/restaurant";
import { getSessionFromCookies } from "@/lib/security";

const estimateSchema = z.object({
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1).max(64),
        quantity: z.number().int().min(1).max(25),
      })
    )
    .min(1)
    .max(30),
});

/** Basket preview: total and ETA, worked out on the server from the real menu. */
export async function POST(request: Request) {
  try {
    const parsed = estimateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid cart items." }, { status: 400 });
    }

    // Only this table's restaurant's menu counts
    const { session } = await getSessionFromCookies();
    const restaurant = session?.table.restaurant ?? (await getDefaultRestaurant());
    if (!restaurant) return NextResponse.json({ error: "No restaurant configured." }, { status: 404 });

    const ids = parsed.data.items.map((i) => i.menuItemId);
    const [dbItems, stationLoads] = await Promise.all([
      prisma.menuItem.findMany({ where: { id: { in: ids }, restaurantId: restaurant.id } }),
      getActiveStationLoads(restaurant.id),
    ]);
    if (dbItems.length === 0) {
      return NextResponse.json({ error: "Menu items not found." }, { status: 404 });
    }
    const itemMap = new Map(dbItems.map((m) => [m.id, m]));

    let totalPoisha = 0;
    const etaItems: Array<{ basePrepMinutes: number; prepType: string; station: string; quantity: number }> = [];
    const unavailable: string[] = [];

    for (const reqItem of parsed.data.items) {
      const dbItem = itemMap.get(reqItem.menuItemId);
      if (!dbItem) {
        unavailable.push(reqItem.menuItemId);
        continue;
      }
      if (
        !dbItem.isAvailable ||
        dbItem.soldOut ||
        (dbItem.stockQuantity !== null && dbItem.stockQuantity < reqItem.quantity)
      ) {
        unavailable.push(dbItem.name);
      }
      totalPoisha += dbItem.pricePoisha * reqItem.quantity;
      etaItems.push({
        basePrepMinutes: dbItem.basePrepMinutes,
        prepType: dbItem.prepType,
        station: dbItem.station,
        quantity: reqItem.quantity,
      });
    }

    const estimate = computeCartOrderEta({ items: etaItems, stationLoads, rushMode: restaurant.rushMode });

    return NextResponse.json({
      minMinutes: estimate.minMinutes,
      maxMinutes: estimate.maxMinutes,
      estimatedMinutes: estimate.estimatedMinutes,
      bottleneckStation: estimate.bottleneckStation,
      rushMode: restaurant.rushMode,
      stationLoads,
      totalPoisha,
      unavailable,
    });
  } catch (error) {
    console.error("POST /api/orders/estimate error:", error);
    return NextResponse.json({ error: "Failed to estimate order ETA." }, { status: 500 });
  }
}
