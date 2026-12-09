import { NextResponse } from "next/server";
import { requireStaffApi } from "@/lib/staffAuth";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { emitCafeEvent } from "@/lib/events";

const createMenuSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(240).optional(),
  category: z.string().trim().min(2).max(40),
  price: z.number().min(0.5).max(500),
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

  try {
    const body = await request.json();
    const parsed = createMenuSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid menu item details." }, { status: 400 });
    }

    const restaurant = await prisma.restaurant.findFirst();
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found." }, { status: 404 });
    }

    const item = await prisma.menuItem.create({
      data: {
        restaurantId: restaurant.id,
        name: parsed.data.name,
        description: parsed.data.description || null,
        category: parsed.data.category,
        price: parsed.data.price,
        emoji: parsed.data.emoji || "🍽️",
        tags: parsed.data.tags || null,
        prepType: parsed.data.prepType,
        basePrepMinutes: parsed.data.basePrepMinutes,
        station: parsed.data.station,
        stockQuantity: parsed.data.stockQuantity ?? null,
        isAvailable:
          parsed.data.stockQuantity === undefined ||
          parsed.data.stockQuantity === null ||
          parsed.data.stockQuantity > 0,
      },
    });

    emitCafeEvent({
      type: "menu:updated",
      restaurantId: restaurant.id,
      menuItemId: item.id,
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    console.error("POST /api/admin/menu error:", error);
    return NextResponse.json({ error: "Failed to add menu item." }, { status: 500 });
  }
}
