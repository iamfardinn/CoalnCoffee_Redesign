import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { computeCartOrderEta, getActiveStationLoads } from "@/lib/eta";

const estimateSchema = z.object({
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1),
        quantity: z.number().int().min(1).max(25),
      })
    )
    .min(1),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = estimateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid cart items." }, { status: 400 });
    }

    const ids = parsed.data.items.map((i) => i.menuItemId);
    const dbItems = await prisma.menuItem.findMany({
      where: { id: { in: ids } },
      include: { restaurant: true },
    });

    if (dbItems.length === 0) {
      return NextResponse.json({ error: "Menu items not found." }, { status: 404 });
    }

    const restaurant = dbItems[0].restaurant;
    const itemMap = new Map(dbItems.map((m) => [m.id, m]));
    const stationLoads = await getActiveStationLoads(restaurant.id);

    let totalAmount = 0;
    const etaItems: Array<{
      basePrepMinutes: number;
      prepType: string;
      station: string;
      quantity: number;
    }> = [];
    const unavailable: string[] = [];

    for (const reqItem of parsed.data.items) {
      const dbItem = itemMap.get(reqItem.menuItemId);
      if (!dbItem) {
        unavailable.push(reqItem.menuItemId);
        continue;
      }
      if (
        !dbItem.isAvailable ||
        (dbItem.stockQuantity !== null && dbItem.stockQuantity < reqItem.quantity)
      ) {
        unavailable.push(dbItem.name);
      }
      totalAmount += dbItem.price * reqItem.quantity;
      etaItems.push({
        basePrepMinutes: dbItem.basePrepMinutes,
        prepType: dbItem.prepType,
        station: dbItem.station,
        quantity: reqItem.quantity,
      });
    }

    const estimate = computeCartOrderEta({
      items: etaItems,
      stationLoads,
      rushMode: restaurant.rushMode,
    });

    return NextResponse.json({
      minMinutes: estimate.minMinutes,
      maxMinutes: estimate.maxMinutes,
      estimatedMinutes: estimate.estimatedMinutes,
      bottleneckStation: estimate.bottleneckStation,
      rushMode: restaurant.rushMode,
      stationLoads,
      totalAmount: Math.round(totalAmount * 100) / 100,
      unavailable,
    });
  } catch (error) {
    console.error("POST /api/orders/estimate error:", error);
    return NextResponse.json({ error: "Failed to estimate order ETA." }, { status: 500 });
  }
}
