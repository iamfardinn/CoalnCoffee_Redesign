import { NextResponse } from "next/server";
import { z } from "zod";
import { createDuel, duelLobby } from "@/lib/duel";
import { duelErrorResponse, duelGuest } from "@/lib/duelApi";
import { rateLimit } from "@/lib/security";

/** This table's duel screen: tables to challenge, the current duel, recent results. */
export async function GET() {
  const { guest, response } = await duelGuest();
  if (!guest) return response;
  try {
    return NextResponse.json(await duelLobby(guest));
  } catch (error) {
    console.error("GET /api/arcade/duels error:", error);
    return NextResponse.json({ error: "Couldn't load the duels." }, { status: 500 });
  }
}

const createSchema = z.object({ opponentTableId: z.string().min(1).max(64) });

/** Challenge another table. */
export async function POST(request: Request) {
  const { guest, response } = await duelGuest();
  if (!guest) return response;
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Pick a table to challenge." }, { status: 400 });

  // Stops one phone spamming other tables with challenges
  const rl = await rateLimit(`duel:invite:${guest.tableId}`, 6, 600);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many challenges. Wait a few minutes and try again." }, { status: 429 });
  }

  try {
    const result = await createDuel(guest, parsed.data.opponentTableId);
    if (!result.ok) return duelErrorResponse(result.error);
    return NextResponse.json({ duel: result.duel }, { status: 201 });
  } catch (error) {
    console.error("POST /api/arcade/duels error:", error);
    return NextResponse.json({ error: "Couldn't send the challenge." }, { status: 500 });
  }
}
