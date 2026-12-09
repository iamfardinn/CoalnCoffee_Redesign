import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { store } from "@/lib/redis";
import { getDefaultRestaurant } from "@/lib/restaurant";
import { getSessionFromCookies, rateLimit, sessionEndedMessage } from "@/lib/security";
import { dhakaDayKey } from "@/lib/time";

const GAMES = ["grind", "rickshaw", "snake", "breaker", "invaders"] as const;
type Game = (typeof GAMES)[number];

/** Highest believable score per game; anything above is a faked request. */
const MAX_SCORE: Record<Game, number> = {
  grind: 100_000,
  rickshaw: 200_000,
  snake: 10_000,
  breaker: 200_000,
  invaders: 300_000,
};

/** Words that never go on the public leaderboard (checked without spaces or symbols). */
const BLOCKED_NAME_PARTS = [
  "fuck", "shit", "bitch", "cunt", "dick", "pussy", "nigg", "fag", "rape", "whore", "slut",
  "khanki", "chudi", "choda", "kuttarbaccha", "haramjada", "magir",
];

const scoreSchema = z.object({
  game: z.enum(GAMES),
  score: z.number().int().min(1),
  guestAlias: z.string().trim().min(1).max(14).optional(),
});

/** Letters, digits and single spaces only; blocked words become "PLAYER". */
function cleanAlias(raw: string | undefined): string {
  const alias = (raw || "PLAYER")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 12);
  const squashed = alias.toLowerCase().replace(/[^a-z]/g, "");
  if (!alias || BLOCKED_NAME_PARTS.some((w) => squashed.includes(w))) return "PLAYER";
  return alias;
}

export async function GET(request: NextRequest) {
  try {
    const game = request.nextUrl.searchParams.get("game") || "all";
    const restaurant = await getDefaultRestaurant();
    if (!restaurant) {
      return NextResponse.json({ leaderboard: {} });
    }

    const dayKey = dhakaDayKey();
    const games: string[] = game === "all" ? [...GAMES] : (GAMES as readonly string[]).includes(game) ? [game] : [];
    const leaderboard: Record<string, Array<{ alias: string; tableNumber: string; score: number }>> = {};

    for (const g of games) {
      const redisKey = `arcade:${restaurant.id}:${dayKey}:${g}`;
      const cached = await store.zrevrangeWithScores(redisKey, 10);
      if (cached.length > 0) {
        leaderboard[g] = cached.map((entry) => {
          const [alias, tableNumber] = entry.member.split("|");
          return { alias: alias || "PLAYER", tableNumber: tableNumber || "T?", score: entry.score };
        });
      } else {
        const dbScores = await prisma.arcadeScore.findMany({
          where: { restaurantId: restaurant.id, dayKey, game: g },
          orderBy: { score: "desc" },
          take: 10,
        });
        leaderboard[g] = dbScores.map((s) => ({ alias: s.guestAlias, tableNumber: s.tableNumber, score: s.score }));
        for (const s of dbScores) {
          await store.zaddMax(redisKey, `${s.guestAlias}|${s.tableNumber}`, s.score, 86400);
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

/** Save a score. Only guests signed in at a table can post, and the table number comes from their session. */
export async function POST(request: Request) {
  try {
    const { session, reason } = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json(
        { error: `Scores are saved for guests at a table. ${sessionEndedMessage(reason)}`, code: reason },
        { status: 401 }
      );
    }
    const parsed = scoreSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success || parsed.data.score > MAX_SCORE[parsed.data.game]) {
      return NextResponse.json({ error: "Invalid score." }, { status: 400 });
    }

    const rl = await rateLimit(`arcade:${session.id}`, 20, 600);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Score submission throttled." }, { status: 429 });
    }

    const restaurantId = session.table.restaurantId;
    const alias = cleanAlias(parsed.data.guestAlias || session.guestName);
    const tableNumber = session.table.tableNumber;
    const dayKey = dhakaDayKey();

    await prisma.arcadeScore.create({
      data: { restaurantId, tableNumber, guestAlias: alias, game: parsed.data.game, score: parsed.data.score, dayKey },
    });

    const redisKey = `arcade:${restaurantId}:${dayKey}:${parsed.data.game}`;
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
