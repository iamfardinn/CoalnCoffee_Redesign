import { NextResponse } from "next/server";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { tvBoard } from "@/lib/duel";
import { getDefaultRestaurant } from "@/lib/restaurant";
import { dhakaDayKey, startOfDhakaDay } from "@/lib/time";

/**
 * Data for the café TV: live duels, open challenges, tonight's table ranking and
 * today's best Rickshaw Rush runs. Shows table numbers and arcade aliases only.
 */
export async function GET() {
  await connection();
  try {
    const restaurant = await getDefaultRestaurant();
    if (!restaurant) return NextResponse.json({ error: "No café set up yet." }, { status: 404 });
    const now = new Date();
    const [board, topRuns] = await Promise.all([
      tvBoard(restaurant.id, startOfDhakaDay(now), now),
      prisma.arcadeScore.findMany({
        where: { restaurantId: restaurant.id, game: "rickshaw", dayKey: dhakaDayKey(now) },
        orderBy: { score: "desc" },
        take: 8,
        select: { guestAlias: true, tableNumber: true, score: true },
      }),
    ]);
    return NextResponse.json(
      {
        restaurant: { name: restaurant.name },
        prize: { percent: restaurant.duelDiscountPercent, maxPoisha: restaurant.duelDiscountMaxPoisha },
        ...board,
        topRuns,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("GET /api/arcade/tv error:", error);
    return NextResponse.json({ error: "Couldn't load the TV board." }, { status: 500 });
  }
}
