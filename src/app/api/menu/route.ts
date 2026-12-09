import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { computeItemEtaRange, getActiveStationLoads } from "@/lib/eta";

export async function GET(request: NextRequest) {
  try {
    const qrSlug = request.nextUrl.searchParams.get("qrSlug");

    let restaurant = null;
    if (qrSlug) {
      const table = await prisma.table.findUnique({
        where: { qrSlug },
        include: { restaurant: true },
      });
      restaurant = table?.restaurant ?? null;
    }

    if (!restaurant) {
      restaurant = await prisma.restaurant.findFirst();
    }

    if (!restaurant) {
      return NextResponse.json({ error: "No restaurant configured." }, { status: 404 });
    }

    const [items, stationLoads] = await Promise.all([
      prisma.menuItem.findMany({
        where: { restaurantId: restaurant.id },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
      getActiveStationLoads(restaurant.id),
    ]);

    const enriched = items.map((item) => {
      const eta = computeItemEtaRange({
        basePrepMinutes: item.basePrepMinutes,
        prepType: item.prepType,
        station: item.station,
        stationLoads,
        rushMode: restaurant.rushMode,
      });

      const inStock =
        item.isAvailable && (item.stockQuantity === null || item.stockQuantity > 0);

      return {
        id: item.id,
        name: item.name,
        description: item.description,
        category: item.category,
        price: item.price,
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
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        tagline: restaurant.tagline,
        rushMode: restaurant.rushMode,
      },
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
