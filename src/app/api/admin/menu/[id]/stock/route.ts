import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireStaffApi } from "@/lib/staffAuth";
import { prisma } from "@/lib/prisma";
import { emitCafeEvent } from "@/lib/events";

const stockSchema = z.object({
  /** The manual on/off switch. Sold-out is separate and follows the stock count. */
  isAvailable: z.boolean().optional(),
  stockQuantity: z.number().int().min(0).max(999).nullable().optional(),
  basePrepMinutes: z.number().int().min(1).max(120).optional(),
  prepType: z.enum(["PRE_COOKED", "COOK_ON_DEMAND"]).optional(),
});

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireStaffApi(["MANAGER", "KITCHEN"]);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const parsed = stockSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid menu update." }, { status: 400 });
    }

    // Only items of the staff member's own restaurant
    const existing = await prisma.menuItem.findFirst({ where: { id, restaurantId: auth.staff.restaurantId } });
    if (!existing) {
      return NextResponse.json({ error: "Menu item not found." }, { status: 404 });
    }

    const nextStock = parsed.data.stockQuantity !== undefined ? parsed.data.stockQuantity : existing.stockQuantity;

    const updated = await prisma.menuItem.update({
      where: { id },
      data: {
        isAvailable: parsed.data.isAvailable ?? existing.isAvailable,
        stockQuantity: nextStock,
        soldOut: nextStock !== null && nextStock <= 0,
        basePrepMinutes: parsed.data.basePrepMinutes ?? existing.basePrepMinutes,
        prepType: parsed.data.prepType ?? existing.prepType,
      },
    });

    emitCafeEvent({ type: "menu:updated", restaurantId: updated.restaurantId, menuItemId: updated.id });
    return NextResponse.json({ item: updated });
  } catch (error) {
    console.error("PATCH /api/admin/menu/[id]/stock error:", error);
    return NextResponse.json({ error: "Failed to update menu item." }, { status: 500 });
  }
}
