import { NextResponse } from "next/server";
import { cancelDuel } from "@/lib/duel";
import { duelErrorResponse, duelGuest } from "@/lib/duelApi";

/** The challenging table takes back a challenge nobody has answered yet. */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { guest, response } = await duelGuest();
  if (!guest) return response;
  try {
    const { id } = await context.params;
    const result = await cancelDuel(guest, id);
    if (!result.ok) return duelErrorResponse(result.error);
    return NextResponse.json({ cancelled: true });
  } catch (error) {
    console.error("POST /api/arcade/duels/[id]/cancel error:", error);
    return NextResponse.json({ error: "Couldn't cancel the challenge." }, { status: 500 });
  }
}
