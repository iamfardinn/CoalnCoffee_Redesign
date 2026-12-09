import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionFromCookies } from "@/lib/security";

export async function GET() {
  try {
    const { session, reason } = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ orders: [], reason }, { status: 401 });
    }

    const orders = await prisma.order.findMany({
      where: { sessionId: session.id },
      orderBy: { createdAt: "desc" },
      include: {
        items: true,
      },
    });

    return NextResponse.json({
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        estimatedMinutes: o.estimatedMinutes,
        estimatedReadyAt: o.estimatedReadyAt.toISOString(),
        totalAmount: o.totalAmount,
        createdAt: o.createdAt.toISOString(),
        itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
        items: o.items,
      })),
    });
  } catch (error) {
    console.error("GET /api/sessions/orders error:", error);
    return NextResponse.json({ error: "Failed to load table orders." }, { status: 500 });
  }
}
