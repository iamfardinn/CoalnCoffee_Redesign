import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaffApi } from "@/lib/staffAuth";
import { prisma } from "@/lib/prisma";
import { emitCafeEvent } from "@/lib/events";

const rushSchema = z.object({ rushMode: z.boolean() });

export async function POST(request: Request) {
  const auth = await requireStaffApi(["MANAGER", "KITCHEN"]);
  if (!auth.ok) return auth.response;

  try {
    const parsed = rushSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid rushMode value." }, { status: 400 });
    }

    const updated = await prisma.restaurant.update({
      where: { id: auth.staff.restaurantId },
      data: { rushMode: parsed.data.rushMode },
    });

    emitCafeEvent({ type: "kitchen:rush", restaurantId: updated.id, rushMode: updated.rushMode });
    return NextResponse.json({ rushMode: updated.rushMode });
  } catch (error) {
    console.error("POST /api/admin/rush-mode error:", error);
    return NextResponse.json({ error: "Failed to toggle rush mode." }, { status: 500 });
  }
}
