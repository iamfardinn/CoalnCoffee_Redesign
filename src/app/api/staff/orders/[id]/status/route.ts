import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireStaffApi } from "@/lib/staffAuth";
import { prisma } from "@/lib/prisma";
import { emitCafeEvent } from "@/lib/events";
import { computeCartOrderEta, getActiveStationLoads } from "@/lib/eta";
import { touchSessionActivity } from "@/lib/security";
import { COOKING_STATUSES, ORDER_STATUSES, canTransition } from "@/lib/orderStatus";

const statusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  /** Kitchen nudges the guest's countdown without changing the status. */
  adjustMinutes: z.number().int().min(-15).max(30).optional(),
  /** Why an order was cancelled (kept for the manager). */
  reason: z.string().trim().max(160).optional(),
});

class StaleError extends Error {}

/**
 * Move an order to its next step. Each step belongs to a role:
 * waiters confirm the table and serve, the kitchen cooks, managers can do all.
 * A cancel puts the order's portions back in stock in the same transaction.
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffApi();
  if (!auth.ok) return auth.response;
  const { role, id: staffId, restaurantId } = auth.staff;

  try {
    const { id } = await context.params;
    const parsed = statusSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid status update." }, { status: 400 });
    }
    const { status, adjustMinutes, reason } = parsed.data;

    const existing = await prisma.order.findFirst({
      where: { id, restaurantId },
      include: { items: { include: { menuItem: { select: { basePrepMinutes: true } } } }, restaurant: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const data: {
      status: string;
      estimatedReadyAt?: Date;
      estimatedMinutes?: number;
      confirmedAt?: Date;
      confirmedById?: string;
      cancelledById?: string;
      cancelReason?: string | null;
    } = { status };

    if (status === existing.status) {
      // Same status: only the kitchen's ETA nudge is allowed
      const cooking = (COOKING_STATUSES as readonly string[]).includes(existing.status);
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
        // The kitchen's clock starts now, so work the ETA out again from the kitchen's load right now
        const eta = computeCartOrderEta({
          items: existing.items.map((i) => ({
            basePrepMinutes: i.menuItem.basePrepMinutes,
            prepType: i.prepType,
            station: i.station,
            quantity: i.quantity,
          })),
          stationLoads: await getActiveStationLoads(restaurantId),
          rushMode: existing.restaurant.rushMode,
        });
        data.confirmedAt = new Date();
        data.confirmedById = staffId;
        data.estimatedMinutes = eta.estimatedMinutes;
        data.estimatedReadyAt = eta.estimatedReadyAt;
      } else if (status === "READY" || status === "SERVED") {
        data.estimatedReadyAt = new Date();
      } else if (status === "CANCELLED") {
        data.cancelledById = staffId;
        data.cancelReason = reason || null;
      }
    }

    const restocked = await prisma.$transaction(async (tx) => {
      // Only move it if nobody else did in the meantime
      const result = await tx.order.updateMany({ where: { id, status: existing.status }, data });
      if (result.count === 0) throw new StaleError();

      if (status !== "CANCELLED" || existing.status === "CANCELLED") return false;
      // Give the portions back; a dish that was sold out comes back on the menu
      let any = false;
      for (const item of existing.items) {
        const back = await tx.menuItem.updateMany({
          where: { id: item.menuItemId, stockQuantity: { not: null } },
          data: { stockQuantity: { increment: item.quantity }, soldOut: false },
        });
        if (back.count > 0) any = true;
      }
      return any;
    });

    const updated = await prisma.order.findUniqueOrThrow({ where: { id } });

    // Staff activity keeps a free table's code alive for guests who are waiting on it
    await touchSessionActivity(updated.sessionId);

    emitCafeEvent({
      type: "order:updated",
      orderId: updated.id,
      restaurantId: updated.restaurantId,
      sessionId: updated.sessionId,
      status: updated.status,
      estimatedReadyAt: updated.estimatedReadyAt.toISOString(),
      estimatedMinutes: updated.estimatedMinutes,
    });
    if (restocked) emitCafeEvent({ type: "menu:updated", restaurantId });
    emitCafeEvent({ type: "table:updated", restaurantId, tableId: updated.tableId });

    return NextResponse.json({
      order: {
        id: updated.id,
        status: updated.status,
        estimatedReadyAt: updated.estimatedReadyAt.toISOString(),
        estimatedMinutes: updated.estimatedMinutes,
      },
    });
  } catch (error) {
    if (error instanceof StaleError) {
      return NextResponse.json(
        { error: "Someone else just updated this order. Refresh and try again.", code: "STALE" },
        { status: 409 }
      );
    }
    console.error("PATCH /api/staff/orders/[id]/status error:", error);
    return NextResponse.json({ error: "Failed to update order status." }, { status: 500 });
  }
}
