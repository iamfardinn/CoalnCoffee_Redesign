import { NextResponse } from "next/server";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { ORDER_DTO_INCLUDE, toOrderDto } from "@/lib/orderDto";
import { getSessionFromCookies } from "@/lib/security";

/** This phone's own orders at its table. */
export async function GET() {
  // Per-request only: never prerendered at build time
  await connection();
  try {
    const { session, reason } = await getSessionFromCookies();
    if (!session) {
      return NextResponse.json({ orders: [], reason }, { status: 401 });
    }

    const orders = await prisma.order.findMany({
      where: { sessionId: session.id },
      orderBy: { createdAt: "desc" },
      include: ORDER_DTO_INCLUDE,
    });

    return NextResponse.json({ orders: orders.map(toOrderDto) });
  } catch (error) {
    console.error("GET /api/sessions/orders error:", error);
    return NextResponse.json({ error: "Failed to load table orders." }, { status: 500 });
  }
}
