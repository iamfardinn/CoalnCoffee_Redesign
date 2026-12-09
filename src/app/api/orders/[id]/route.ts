import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
        table: true,
        restaurant: {
          select: {
            id: true,
            name: true,
            tagline: true,
            rushMode: true,
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    return NextResponse.json({
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        estimatedMinutes: order.estimatedMinutes,
        estimatedReadyAt: order.estimatedReadyAt.toISOString(),
        totalAmount: order.totalAmount,
        notes: order.notes,
        guestAlias: order.guestAlias,
        tableNumber: order.table.tableNumber,
        qrSlug: order.table.qrSlug,
        createdAt: order.createdAt.toISOString(),
        updatedAt: order.updatedAt.toISOString(),
        items: order.items,
        restaurant: order.restaurant,
      },
    });
  } catch (error) {
    console.error("GET /api/orders/[id] error:", error);
    return NextResponse.json({ error: "Failed to load order." }, { status: 500 });
  }
}
