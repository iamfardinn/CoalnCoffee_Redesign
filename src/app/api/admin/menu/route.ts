import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaffApi } from "@/lib/staffAuth";
import { prisma } from "@/lib/prisma";
import { emitCafeEvent } from "@/lib/events";
import { MAX_ITEM_PRICE_TAKA, takaToPoisha } from "@/lib/money";

const createMenuSchema = z.object({
  name: z.string().trim().min(2).max(80),
  nameBn: z.string().trim().max(80).optional(),
  description: z.string().trim().max(240).optional(),
  category: z.string().trim().min(2).max(40),
  /** Price in taka, as typed by the manager */
  priceTaka: z.number().min(1).max(MAX_ITEM_PRICE_TAKA),
  emoji: z.string().trim().max(8).optional(),
  tags: z.string().trim().max(100).optional(),
  prepType: z.enum(["PRE_COOKED", "COOK_ON_DEMAND"]),
  basePrepMinutes: z.number().int().min(1).max(90),
  station: z.enum(["MAIN_KITCHEN", "GRILL", "FRYER", "BEVERAGE"]),
  stockQuantity: z.number().int().min(0).max(999).nullable().optional(),
});

export async function POST(request: Request) {
  const auth = await requireStaffApi(["MANAGER"]);
  if (!auth.ok) return auth.response;
  const restaurantId = auth.staff.restaurantId;

  try {
    const parsed = createMenuSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      return NextResponse.json(
        {
          error:
            field === "priceTaka"
              ? `Price must be between ৳1 and ৳${MAX_ITEM_PRICE_TAKA.toLocaleString("en-IN")}.`
              : field === "name"
                ? "The name needs 2 to 80 characters."
                : "Check the menu item details.",
        },
        { status: 400 }
      );
    }
    const d = parsed.data;
    const stock = d.stockQuantity ?? null;

    const item = await prisma.menuItem.create({
      data: {
        restaurantId,
        name: d.name,
        nameBn: d.nameBn || null,
        description: d.description || null,
        category: d.category,
        pricePoisha: takaToPoisha(d.priceTaka),
        emoji: d.emoji || "🍽️",
        tags: d.tags || null,
        prepType: d.prepType,
        basePrepMinutes: d.basePrepMinutes,
        station: d.station,
        stockQuantity: stock,
        soldOut: stock === 0,
      },
    });

    emitCafeEvent({ type: "menu:updated", restaurantId, menuItemId: item.id });
    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    console.error("POST /api/admin/menu error:", error);
    return NextResponse.json({ error: "Failed to add menu item." }, { status: 500 });
  }
}
