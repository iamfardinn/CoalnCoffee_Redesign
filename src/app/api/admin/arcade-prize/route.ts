import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaffApi } from "@/lib/staffAuth";
import { prisma } from "@/lib/prisma";
import { takaToPoisha } from "@/lib/money";

const MAX_DUEL_PERCENT = 30;
const MAX_DUEL_CAP_TAKA = 5_000;

const schema = z.object({
  /** 0 switches the prize off */
  percent: z.number().int().min(0).max(MAX_DUEL_PERCENT),
  /** Most a prize can take off one bill; 0 = no cap */
  maxTaka: z.number().int().min(0).max(MAX_DUEL_CAP_TAKA),
});

/** Manager sets the arcade duel prize (bill discount for the winning table). */
export async function POST(request: Request) {
  const auth = await requireStaffApi(["MANAGER"]);
  if (!auth.ok) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: `Use 0–${MAX_DUEL_PERCENT}% and a cap of ৳0–${MAX_DUEL_CAP_TAKA}.` },
      { status: 400 }
    );
  }
  try {
    const updated = await prisma.restaurant.update({
      where: { id: auth.staff.restaurantId },
      data: {
        duelDiscountPercent: parsed.data.percent,
        duelDiscountMaxPoisha: takaToPoisha(parsed.data.maxTaka),
      },
      select: { duelDiscountPercent: true, duelDiscountMaxPoisha: true },
    });
    return NextResponse.json(updated);
  } catch (error) {
    console.error("POST /api/admin/arcade-prize error:", error);
    return NextResponse.json({ error: "Couldn't save the prize." }, { status: 500 });
  }
}
