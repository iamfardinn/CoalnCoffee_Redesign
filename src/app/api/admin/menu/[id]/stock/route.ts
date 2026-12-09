import { NextRequest, NextResponse } from "next/server";
import { requireStaffApi } from "@/lib/staffAuth";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { emitCafeEvent } from "@/lib/events";

const stockSchema = z.object({
  isAvailable: z.boolean().optional(),
  stockQuantity: z.number().int().min(0).max(999).nullable().optional(),
  basePrepMinutes: z.number().int().min(1).max(120).optional(),
  prepType: z.enum(["PRE_COOKED", "COOK_ON_DEMAND"]).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffApi(["MANAGER", "KITCHEN"]);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const body = await request.json();
    const parsed = stockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid menu update payload." }, { status: 400 });
    }

    const existing = await prisma.menuItem.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Menu item not found." }, { status: 404 });
    }

    const nextStock =
      parsed.data.stockQuantity !== undefined
        ? parsed.data.stockQuantity
        : existing.stockQuantity;
    let nextAvailable =
      parsed.data.isAvailable !== undefined
        ? parsed.data.isAvailable
        : existing.isAvailable;

    // If staff replenishes stock above 0 without explicitly turning availability off, ensure available
    if (
      parsed.data.stockQuantity !== undefined &&
      parsed.data.isAvailable === undefined &&
      (nextStock === null || nextStock > 0)
    ) {
      nextAvailable = true;
    }

    const updated = await prisma.menuItem.update({
      where: { id },
      data: {
        isAvailable: nextAvailable,
        stockQuantity: nextStock,
        basePrepMinutes: parsed.data.basePrepMinutes ?? existing.basePrepMinutes,
        prepType: parsed.data.prepType ?? existing.prepType,
      },
    });

    emitCafeEvent({
      type: "menu:updated",
      restaurantId: updated.restaurantId,
      menuItemId: updated.id,
    });

    return NextResponse.json({ item: updated });
  } catch (error) {
    console.error("PATCH /api/admin/menu/[id]/stock error:", error);
    return NextResponse.json({ error: "Failed to update menu item." }, { status: 500 });
  }
}
