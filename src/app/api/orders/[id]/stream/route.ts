import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { subscribeCafeEvents } from "@/lib/events";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          closed = true;
        }
      };

      const initialOrder = await prisma.order.findUnique({
        where: { id },
        include: {
          table: true,
          restaurant: { select: { rushMode: true } },
        },
      });

      if (!initialOrder) {
        send("error", { message: "Order not found" });
        controller.close();
        return;
      }

      send("snapshot", {
        orderId: initialOrder.id,
        orderNumber: initialOrder.orderNumber,
        status: initialOrder.status,
        estimatedMinutes: initialOrder.estimatedMinutes,
        estimatedReadyAt: initialOrder.estimatedReadyAt.toISOString(),
        rushMode: initialOrder.restaurant.rushMode,
        updatedAt: initialOrder.updatedAt.toISOString(),
      });

      const unsubscribe = subscribeCafeEvents((evt) => {
        if (evt.type === "order:updated" && evt.orderId === id) {
          send("order:updated", evt);
        } else if (
          evt.type === "kitchen:rush" &&
          evt.restaurantId === initialOrder.restaurantId
        ) {
          send("kitchen:rush", evt);
        }
      });

      const heartbeat = setInterval(() => {
        send("ping", { ts: Date.now() });
      }, 15000);

      request.signal.addEventListener("abort", () => {
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
