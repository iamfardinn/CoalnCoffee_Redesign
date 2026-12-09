import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { store } from "@/lib/redis";
import { getSessionFromCookies, rateLimit } from "@/lib/security";

const scoreSchema = z.object({
  game: z.enum(["grind", "rickshaw", "snake", "breaker", "invaders"]),
  score: z.number().int().min(1).max(1000000),
  guestAlias: z.string().trim().min(1).max(14).optional(),
  tableNumber: z.string().trim().max(10).optional(),
});

function getDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function GET(request: NextRequest) {
  try {
    const game = request.nextUrl.searchParams.get("game") || "all";
    const restaurant = await prisma.restaurant.findFirst();
    if (!restaurant) {
      return NextResponse.json({ leaderboard: {} });
    }

    const dayKey = getDayKey();
    const games = game === "all" ? ["grind", "rickshaw", "snake", "breaker", "invaders"] : [game];
    const leaderboard: Record<
      string,
      Array<{ alias: string; tableNumber: string; score: number }>
    > = {};

    for (const g of games) {
      const redisKey = `arcade:${restaurant.id}:${dayKey}:${g}`;
      const cached = await store.zrevrangeWithScores(redisKey, 10);
      if (cached.length > 0) {
        leaderboard[g] = cached.map((entry) => {
          const [alias, tableNumber] = entry.member.split("|");
          return {
            alias: alias || "PLAYER",
            tableNumber: tableNumber || "T?",
            score: entry.score,
          };
        });
      } else {
        const dbScores = await prisma.arcadeScore.findMany({
          where: { restaurantId: restaurant.id, dayKey, game: g },
          orderBy: { score: "desc" },
          take: 10,
        });
        leaderboard[g] = dbScores.map((s) => ({
          alias: s.guestAlias,
          tableNumber: s.tableNumber,
          score: s.score,
        }));
        for (const s of dbScores) {
          await store.zaddMax(
            redisKey,
            `${s.guestAlias}|${s.tableNumber}`,
            s.score,
            86400
          );
        }
      }
    }

    return NextResponse.json({ dayKey, leaderboard });
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) {
      throw error;
    }
    console.error("GET /api/arcade/score error:", error);
    return NextResponse.json({ error: "Failed to load leaderboard." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    // Playing a game counts as being active at the table
    const { session } = await getSessionFromCookies(undefined, { activityAt: new Date() });
    const body = await request.json();
    const parsed = scoreSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid score payload." }, { status: 400 });
    }

    const restaurant = session?.table.restaurant ?? (await prisma.restaurant.findFirst());
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found." }, { status: 404 });
    }

    const rl = await rateLimit(
      `arcade:${session?.id ?? "guest"}:${parsed.data.game}`,
      25,
      120
    );
    if (!rl.allowed) {
      return NextResponse.json({ error: "Score submission throttled." }, { status: 429 });
    }

    const alias = (parsed.data.guestAlias || "ARCADE")
      .toUpperCase()
      .replace(/[|]/g, "")
      .slice(0, 12);
    const tableNumber =
      session?.table.tableNumber || parsed.data.tableNumber || "GUEST";
    const dayKey = getDayKey();

    await prisma.arcadeScore.create({
      data: {
        restaurantId: restaurant.id,
        tableNumber,
        guestAlias: alias,
        game: parsed.data.game,
        score: parsed.data.score,
        dayKey,
      },
    });

    const redisKey = `arcade:${restaurant.id}:${dayKey}:${parsed.data.game}`;
    await store.zaddMax(redisKey, `${alias}|${tableNumber}`, parsed.data.score, 86400);

    const updated = await store.zrevrangeWithScores(redisKey, 10);
    return NextResponse.json({
      saved: true,
      leaderboard: updated.map((entry) => {
        const [a, t] = entry.member.split("|");
        return { alias: a, tableNumber: t, score: entry.score };
      }),
    });
  } catch (error) {
    console.error("POST /api/arcade/score error:", error);
    return NextResponse.json({ error: "Failed to save score." }, { status: 500 });
  }
}
