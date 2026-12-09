import { NextResponse } from "next/server";
import { z } from "zod";
import { respondToDuel } from "@/lib/duel";
import { duelErrorResponse, duelGuest } from "@/lib/duelApi";

const schema = z.object({ accept: z.boolean() });

/** The challenged table accepts (starts the countdown) or declines. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { guest, response } = await duelGuest();
  if (!guest) return response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Accept or decline the challenge." }, { status: 400 });
  try {
    const { id } = await context.params;
    const result = await respondToDuel(guest, id, parsed.data.accept);
    if (!result.ok) return duelErrorResponse(result.error);
    return NextResponse.json({ duel: result.duel });
  } catch (error) {
    console.error("POST /api/arcade/duels/[id]/respond error:", error);
    return NextResponse.json({ error: "Couldn't answer the challenge." }, { status: 500 });
  }
}
