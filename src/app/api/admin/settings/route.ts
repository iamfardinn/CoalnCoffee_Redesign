import { NextResponse } from "next/server";
import { requireStaffApi } from "@/lib/staffAuth";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { MAX_IDLE_UNLOCK_MINUTES, MIN_IDLE_UNLOCK_MINUTES } from "@/lib/security";

const settingsSchema = z.object({
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  geofenceRadiusMeter: z.number().int().min(10).max(500).optional(),
  allowedCidrs: z.string().max(250).optional(),
  idleUnlockMinutes: z
    .number()
    .int()
    .min(MIN_IDLE_UNLOCK_MINUTES)
    .max(MAX_IDLE_UNLOCK_MINUTES)
    .optional(),
});

export async function POST(request: Request) {
  const auth = await requireStaffApi(["MANAGER"]);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid venue settings." }, { status: 400 });
    }

    const restaurant = await prisma.restaurant.findFirst();
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found." }, { status: 404 });
    }

    const updated = await prisma.restaurant.update({
      where: { id: restaurant.id },
      data: {
        latitude: parsed.data.latitude ?? restaurant.latitude,
        longitude: parsed.data.longitude ?? restaurant.longitude,
        geofenceRadiusMeter:
          parsed.data.geofenceRadiusMeter ?? restaurant.geofenceRadiusMeter,
        allowedCidrs:
          parsed.data.allowedCidrs !== undefined
            ? parsed.data.allowedCidrs
            : restaurant.allowedCidrs,
        idleUnlockMinutes: parsed.data.idleUnlockMinutes ?? restaurant.idleUnlockMinutes,
      },
    });

    return NextResponse.json({
      idleUnlockMinutes: updated.idleUnlockMinutes,
      latitude: updated.latitude,
      longitude: updated.longitude,
      geofenceRadiusMeter: updated.geofenceRadiusMeter,
      allowedCidrs: updated.allowedCidrs || "",
    });
  } catch (error) {
    console.error("POST /api/admin/settings error:", error);
    return NextResponse.json({ error: "Failed to update settings." }, { status: 500 });
  }
}
