import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  MIN_PASSWORD_LENGTH,
  STAFF_ROLES,
  hashPassword,
  requireStaffApi,
} from "@/lib/staffAuth";

const updateSchema = z.object({
  isActive: z.boolean().optional(),
  role: z.enum(STAFF_ROLES).optional(),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(200).optional(),
});

type Context = { params: Promise<{ id: string }> };

async function findTarget(id: string, restaurantId: string) {
  const target = await prisma.staffUser.findUnique({ where: { id } });
  return target && target.restaurantId === restaurantId ? target : null;
}

/** Would this change leave the restaurant with no active manager? */
async function removesLastManager(targetId: string, restaurantId: string) {
  const otherManagers = await prisma.staffUser.count({
    where: { restaurantId, role: "MANAGER", isActive: true, id: { not: targetId } },
  });
  return otherManagers === 0;
}

/** Manager-only: switch an account on/off, change role, or set a new password. */
export async function PATCH(request: NextRequest, context: Context) {
  const auth = await requireStaffApi(["MANAGER"]);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const parsed = updateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: `Check the details. Passwords need at least ${MIN_PASSWORD_LENGTH} characters.` },
        { status: 400 }
      );
    }

    const target = await findTarget(id, auth.staff.restaurantId);
    if (!target) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const { isActive, role, password } = parsed.data;
    const isSelf = target.id === auth.staff.id;
    if (isSelf && (isActive === false || (role && role !== "MANAGER"))) {
      return NextResponse.json(
        { error: "You can't switch off or demote your own account." },
        { status: 400 }
      );
    }
    if (
      target.role === "MANAGER" &&
      (isActive === false || (role && role !== "MANAGER")) &&
      (await removesLastManager(target.id, auth.staff.restaurantId))
    ) {
      return NextResponse.json(
        { error: "Keep at least one active manager account." },
        { status: 400 }
      );
    }

    const updated = await prisma.staffUser.update({
      where: { id: target.id },
      data: {
        ...(isActive !== undefined ? { isActive } : {}),
        ...(role ? { role } : {}),
        ...(password ? { passwordHash: await hashPassword(password) } : {}),
      },
      select: { id: true, name: true, username: true, role: true, isActive: true },
    });

    // Switching someone off, changing their role or resetting their password signs them out everywhere
    if (!isSelf && (isActive === false || role || password)) {
      await prisma.staffSession.deleteMany({ where: { staffId: target.id } });
    }

    return NextResponse.json({ staff: updated });
  } catch (error) {
    console.error("PATCH /api/admin/staff/[id] error:", error);
    return NextResponse.json({ error: "Failed to update account." }, { status: 500 });
  }
}

/** Manager-only: delete an account. */
export async function DELETE(_request: NextRequest, context: Context) {
  const auth = await requireStaffApi(["MANAGER"]);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const target = await findTarget(id, auth.staff.restaurantId);
    if (!target) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    if (target.id === auth.staff.id) {
      return NextResponse.json({ error: "You can't delete your own account." }, { status: 400 });
    }
    if (
      target.role === "MANAGER" &&
      target.isActive &&
      (await removesLastManager(target.id, auth.staff.restaurantId))
    ) {
      return NextResponse.json(
        { error: "Keep at least one active manager account." },
        { status: 400 }
      );
    }

    await prisma.staffUser.delete({ where: { id: target.id } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("DELETE /api/admin/staff/[id] error:", error);
    return NextResponse.json({ error: "Failed to delete account." }, { status: 500 });
  }
}
