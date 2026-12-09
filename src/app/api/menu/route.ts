import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { computeItemEtaRange, getActiveStationLoads } from "@/lib/eta";
import { getDefaultRestaurant } from "@/lib/restaurant";

export async function GET(request: NextRequest) {
  try {
    const qrSlug = request.nextUrl.searchParams.get("qrSlug");

    let restaurant = null;
    if (qrSlug) {
      const table = await prisma.table.findUnique({ where: { qrSlug }, include: { restaurant: true } });
      restaurant = table?.restaurant ?? null;
    }
    restaurant ??= await getDefaultRestaurant();
    if (!restaurant) {
      return NextResponse.json({ error: "No restaurant configured." }, { status: 404 });
    }
    const { id: restaurantId, rushMode } = restaurant;

    const [items, stationLoads] = await Promise.all([
      prisma.menuItem.findMany({
        where: { restaurantId },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
      getActiveStationLoads(restaurantId),
    ]);

    const enriched = items.map((item) => {
      const eta = computeItemEtaRange({
        basePrepMinutes: item.basePrepMinutes,
        prepType: item.prepType,
        station: item.station,
        stationLoads,
        rushMode,
      });
      const inStock =
        item.isAvailable && !item.soldOut && (item.stockQuantity === null || item.stockQuantity > 0);

      return {
        id: item.id,
        name: item.name,
        nameBn: item.nameBn,
        description: item.description,
        category: item.category,
        pricePoisha: item.pricePoisha,
        imageUrl: item.imageUrl,
        emoji: item.emoji,
        tags: item.tags ? item.tags.split(",").map((t) => t.trim()).filter(Boolean) : [],
        prepType: item.prepType,
        basePrepMinutes: item.basePrepMinutes,
        station: item.station,
        stockQuantity: item.stockQuantity,
        isAvailable: inStock,
        etaMinMinutes: eta.minMinutes,
        etaMaxMinutes: eta.maxMinutes,
        stationQueueLoad: eta.queueLoad,
      };
    });

    return NextResponse.json({
      restaurant: { id: restaurantId, name: restaurant.name, tagline: restaurant.tagline, rushMode },
      stationLoads,
      items: enriched,
    });
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) {
      throw error;
    }
    console.error("GET /api/menu error:", error);
    return NextResponse.json({ error: "Failed to load live menu." }, { status: 500 });
  }
}
