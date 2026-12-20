import { NextResponse } from "next/server";
import { getSessionFromCookies, sessionEndedMessage } from "@/lib/security";
import { sseResponse } from "@/lib/sse";

/** Hosts with a time limit (Vercel) may keep this stream open this long; see SSE_MAX_LIFETIME_MS. */
export const maxDuration = 300;

/**
 * Live events for one guest phone: its own orders, its own sign-out, and menu
 * or rush changes at its restaurant. Nothing about other guests' orders.
 */
export async function GET(request: Request) {
  const { session, reason } = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: sessionEndedMessage(reason), code: reason }, { status: 401 });
  }
  const sessionId = session.id;
  const restaurantId = session.table.restaurantId;
  const tableId = session.tableId;

  return sseResponse({
    request,
    connectionKey: `guest:${sessionId}`,
    forward: (evt) => {
      if (evt.restaurantId !== restaurantId) return null;
      switch (evt.type) {
        case "order:created":
        case "order:updated":
          return evt.sessionId === sessionId ? { event: evt.type, data: evt } : null;
        case "session:revoked":
          return evt.sessionId === sessionId ? { event: evt.type, data: { sessionId } } : null;
        case "menu:updated":
        case "kitchen:rush":
          return { event: evt.type, data: evt };
        case "duel:updated":
          // Only the two tables in the duel hear about it
          return evt.tableIds.includes(tableId) ? { event: evt.type, data: evt } : null;
        default:
          return null;
      }
    },
  });
}
