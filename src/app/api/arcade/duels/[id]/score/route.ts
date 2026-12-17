import { NextResponse } from "next/server";
import { z } from "zod";
import { cleanAlias } from "@/lib/arcadeAlias";
import { DUEL_ERROR_MESSAGE, reportDuelScore } from "@/lib/duel";
import { duelGuest } from "@/lib/duelApi";
import { rateLimit } from "@/lib/security";

const schema = z.object({
  score: z.number().int().min(0).max(100_000),
  distance: z.number().int().min(0).max(10_000_000),
  laneX: z.number().min(0).max(400),
  final: z.boolean().default(false),
  alias: z.string().trim().max(14).optional(),
});

const MESSAGES = {
  ...DUEL_ERROR_MESSAGE,
  NOT_STARTED: "The round hasn't started yet.",
  TIME_UP: "The round is over.",
  IMPLAUSIBLE: "That score isn't possible.",
};

/** One phone's live score in a duel, about once a second. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { guest, response } = await duelGuest();
  if (!guest) return response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid score." }, { status: 400 });

  // About 1 a second is expected; allow bursts after a bad connection
  const rl = await rateLimit(`duel:score:${guest.id}`, 240, 120);
  if (!rl.allowed) return NextResponse.json({ error: "Too many score updates." }, { status: 429 });

  try {
    const { id } = await context.params;
    const result = await reportDuelScore(guest, id, {
      ...parsed.data,
      alias: cleanAlias(parsed.data.alias || guest.guestName),
    });
    if (!result.ok) {
      const status = result.error === "NOT_FOUND" ? 404 : result.error === "NOT_YOURS" ? 403 : 409;
      return NextResponse.json({ error: MESSAGES[result.error], code: result.error }, { status });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/arcade/duels/[id]/score error:", error);
    return NextResponse.json({ error: "Couldn't save the score." }, { status: 500 });
  }
}
