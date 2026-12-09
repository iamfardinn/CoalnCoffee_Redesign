import { NextResponse } from "next/server";
import { requireStaffApi } from "@/lib/staffAuth";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { emitCafeEvent } from "@/lib/events";

const rushSchema = z.object({
  rushMode: z.boolean(),
});

export async function POST(request: Request) {
  const auth = await requireStaffApi(["MANAGER", "KITCHEN"]);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = rushSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid rushMode value." }, { status: 400 });
    }

    const restaurant = await prisma.restaurant.findFirst();
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found." }, { status: 404 });
    }

    const updated = await prisma.restaurant.update({
      where: { id: restaurant.id },
      data: { rushMode: parsed.data.rushMode },
    });

    emitCafeEvent({
      type: "kitchen:rush",
      restaurantId: updated.id,
      rushMode: updated.rushMode,
    });

    return NextResponse.json({ rushMode: updated.rushMode });
  } catch (error) {
    console.error("POST /api/admin/rush-mode error:", error);
    return NextResponse.json({ error: "Failed to toggle rush mode." }, { status: 500 });
  }
}
