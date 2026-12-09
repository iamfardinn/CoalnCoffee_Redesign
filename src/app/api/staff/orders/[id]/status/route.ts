import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireStaffApi } from "@/lib/staffAuth";
import { prisma } from "@/lib/prisma";
import { emitCafeEvent } from "@/lib/events";
import { touchSessionActivity } from "@/lib/security";
import { ORDER_STATUSES, canTransition } from "@/lib/tableFlow";

const statusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  /** Kitchen nudges the guest's countdown without changing the status. */
  adjustMinutes: z.number().int().min(-15).max(30).optional(),
});

/**
 * Move an order to its next step. Each step belongs to a role:
 * waiters confirm the table and serve, the kitchen cooks, managers can do all.
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffApi();
  if (!auth.ok) return auth.response;
  const role = auth.staff.role;

  try {
    const { id } = await context.params;
    const parsed = statusSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid status update." }, { status: 400 });
    }
    const { status, adjustMinutes } = parsed.data;

    const existing = await prisma.order.findUnique({ where: { id } });
    if (!existing || existing.restaurantId !== auth.staff.restaurantId) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const data: {
      status: string;
      estimatedReadyAt?: Date;
      estimatedMinutes?: number;
      confirmedAt?: Date;
    } = { status };

    if (status === existing.status) {
      // Same status: only the kitchen's ETA nudge is allowed
      const cooking = existing.status === "CONFIRMED" || existing.status === "PREPARING";
      if (typeof adjustMinutes !== "number" || !cooking || !["KITCHEN", "MANAGER"].includes(role)) {
        return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
      }
      data.estimatedReadyAt = new Date(
        Math.max(Date.now() + 60_000, existing.estimatedReadyAt.getTime() + adjustMinutes * 60_000)
      );
      data.estimatedMinutes = Math.max(1, existing.estimatedMinutes + adjustMinutes);
    } else {
      if (!canTransition(existing.status, status, role)) {
        return NextResponse.json(
          {
            error: `A ${role.toLowerCase()} can't move an order from ${existing.status.toLowerCase()} to ${status.toLowerCase()}.`,
            code: "STEP_NOT_ALLOWED",
          },
          { status: 409 }
        );
      }
      if (status === "CONFIRMED") {
        // The kitchen's clock starts once the waiter has confirmed the table
        data.confirmedAt = new Date();
        data.estimatedReadyAt = new Date(Date.now() + existing.estimatedMinutes * 60_000);
      } else if (status === "READY" || status === "SERVED") {
        data.estimatedReadyAt = new Date();
      }
    }

    // Only move it if nobody else did in the meantime
    const result = await prisma.order.updateMany({
      where: { id, status: existing.status },
      data,
    });
    if (result.count === 0) {
      return NextResponse.json(
        { error: "Someone else just updated this order. Refresh and try again.", code: "STALE" },
        { status: 409 }
      );
    }
    const updated = await prisma.order.findUniqueOrThrow({ where: { id } });

    // Staff activity keeps a free table's code alive for guests who are waiting on it
    await touchSessionActivity(updated.sessionId);

    emitCafeEvent({
      type: "order:updated",
      orderId: updated.id,
      restaurantId: updated.restaurantId,
      status: updated.status,
      estimatedReadyAt: updated.estimatedReadyAt.toISOString(),
      estimatedMinutes: updated.estimatedMinutes,
    });
    emitCafeEvent({ type: "table:updated", tableId: updated.tableId });

    return NextResponse.json({
      order: {
        id: updated.id,
        status: updated.status,
        estimatedReadyAt: updated.estimatedReadyAt.toISOString(),
        estimatedMinutes: updated.estimatedMinutes,
      },
    });
  } catch (error) {
    console.error("PATCH /api/staff/orders/[id]/status error:", error);
    return NextResponse.json({ error: "Failed to update order status." }, { status: 500 });
  }
}
