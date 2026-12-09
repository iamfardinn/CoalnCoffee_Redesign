import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ORDER_DTO_INCLUDE, toOrderDto } from "@/lib/orderDto";
import { getCookieSessionId } from "@/lib/security";

/** One order, for the guest who placed it (still works after the bill is closed). */
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const sessionId = await getCookieSessionId();
    const order = sessionId
      ? await prisma.order.findFirst({
          where: { id, sessionId },
          include: {
            ...ORDER_DTO_INCLUDE,
            restaurant: { select: { id: true, name: true, tagline: true, rushMode: true } },
          },
        })
      : null;

    // Same answer for "not yours" and "doesn't exist", so order ids can't be probed
    if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });

    return NextResponse.json({ order: { ...toOrderDto(order), restaurant: order.restaurant } });
  } catch (error) {
    console.error("GET /api/orders/[id] error:", error);
    return NextResponse.json({ error: "Failed to load order." }, { status: 500 });
  }
}
