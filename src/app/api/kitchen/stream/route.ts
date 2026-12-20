import { requireStaffApi } from "@/lib/staffAuth";
import { sseResponse } from "@/lib/sse";

/** Hosts with a time limit (Vercel) may keep this stream open this long; see SSE_MAX_LIFETIME_MS. */
export const maxDuration = 300;

/**
 * Live events for the staff screens (waiter floor board, kitchen display).
 * Staff only, and only events of the staff member's own restaurant.
 * Guests use /api/sessions/stream, which carries only their own orders.
 */
export async function GET(request: Request) {
  const auth = await requireStaffApi();
  if (!auth.ok) return auth.response;
  const { restaurantId, id } = auth.staff;

  return sseResponse({
    request,
    connectionKey: `staff:${id}`,
    forward: (evt) => (evt.restaurantId === restaurantId ? { event: evt.type, data: evt } : null),
  });
}
