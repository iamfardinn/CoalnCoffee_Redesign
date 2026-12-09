import { NextResponse } from "next/server";
import { getSessionFromCookies, sessionEndedMessage } from "@/lib/security";
import { DUEL_ERROR_MESSAGE, type DuelError } from "@/lib/duel";

/** The signed-in guest for a duel route, or the 401 response to send. */
export async function duelGuest() {
  const { session, reason } = await getSessionFromCookies();
  if (!session) {
    return {
      guest: null,
      response: NextResponse.json({ error: sessionEndedMessage(reason), code: reason }, { status: 401 }),
    } as const;
  }
  return { guest: session, response: null } as const;
}

const STATUS: Record<DuelError, number> = {
  NOT_AT_TABLE: 403,
  SAME_TABLE: 400,
  TABLE_NOT_FOUND: 404,
  OPPONENT_NOT_PLAYING: 409,
  ALREADY_IN_DUEL: 409,
  OPPONENT_BUSY: 409,
  NOT_FOUND: 404,
  NOT_YOURS: 403,
  NOT_OPEN: 409,
};

export function duelErrorResponse(error: DuelError) {
  return NextResponse.json({ error: DUEL_ERROR_MESSAGE[error], code: error }, { status: STATUS[error] });
}
