import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaffApi } from "@/lib/staffAuth";
import { prisma } from "@/lib/prisma";
import { MAX_IDLE_UNLOCK_MINUTES, MIN_IDLE_UNLOCK_MINUTES } from "@/lib/security";

const settingsSchema = z.object({
  idleUnlockMinutes: z.number().int().min(MIN_IDLE_UNLOCK_MINUTES).max(MAX_IDLE_UNLOCK_MINUTES),
});

/** Café settings a manager can change. */
export async function POST(request: Request) {
  const auth = await requireStaffApi(["MANAGER"]);
  if (!auth.ok) return auth.response;

  try {
    const parsed = settingsSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: `Pick between ${MIN_IDLE_UNLOCK_MINUTES} and ${MAX_IDLE_UNLOCK_MINUTES} minutes.` },
        { status: 400 }
      );
    }

    const updated = await prisma.restaurant.update({
      where: { id: auth.staff.restaurantId },
      data: { idleUnlockMinutes: parsed.data.idleUnlockMinutes },
    });
    return NextResponse.json({ idleUnlockMinutes: updated.idleUnlockMinutes });
  } catch (error) {
    console.error("POST /api/admin/settings error:", error);
    return NextResponse.json({ error: "Failed to update settings." }, { status: 500 });
  }
}
