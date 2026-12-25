import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCookieSessionId } from "@/lib/security";
import { sseResponse } from "@/lib/sse";

/** Hosts with a time limit (Vercel) may keep this stream open this long; see SSE_MAX_LIFETIME_MS. */
export const maxDuration = 300;

/** Live updates for one order. Only the phone that placed it may watch it. */
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const sessionId = await getCookieSessionId();
  const order = sessionId
    ? await prisma.order.findFirst({
        where: { id, sessionId },
        include: { restaurant: { select: { rushMode: true } } },
      })
    : null;
  // Same answer for "not yours" and "doesn't exist", so order ids can't be probed
  if (!order || !sessionId) return NextResponse.json({ error: "Order not found." }, { status: 404 });

  return sseResponse({
    request,
    connectionKey: `guest:${sessionId}`,
    initial: [
      {
        event: "snapshot",
        data: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          estimatedMinutes: order.estimatedMinutes,
          estimatedReadyAt: order.estimatedReadyAt.toISOString(),
          rushMode: order.restaurant.rushMode,
          updatedAt: order.updatedAt.toISOString(),
          paidAt: order.paidAt?.toISOString() ?? null,
        },
      },
    ],
    forward: (evt) => {
      if (evt.type === "order:updated" && evt.orderId === id) return { event: evt.type, data: evt };
      if (evt.type === "kitchen:rush" && evt.restaurantId === order.restaurantId) return { event: evt.type, data: evt };
      // The waiter closed the bill: this phone's visit is over
      if (evt.type === "session:revoked" && evt.sessionId === sessionId) return { event: "visit:ended", data: { billClosed: true } };
      return null;
    },
  });
}
