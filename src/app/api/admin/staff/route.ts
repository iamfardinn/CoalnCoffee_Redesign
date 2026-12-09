import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  MIN_PASSWORD_LENGTH,
  STAFF_ROLES,
  hashPassword,
  normalizeUsername,
  requireStaffApi,
} from "@/lib/staffAuth";

const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, "Username: letters, numbers, dots, dashes or underscores only."),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(200),
  role: z.enum(STAFF_ROLES),
});

/** Manager-only: list staff accounts. */
export async function GET() {
  const auth = await requireStaffApi(["MANAGER"]);
  if (!auth.ok) return auth.response;

  const staff = await prisma.staffUser.findMany({
    where: { restaurantId: auth.staff.restaurantId },
    orderBy: [{ role: "asc" }, { name: "asc" }],
    select: { id: true, name: true, username: true, role: true, isActive: true, createdAt: true },
  });

  return NextResponse.json({
    currentStaffId: auth.staff.id,
    staff: staff.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() })),
  });
}

/** Manager-only: create a staff account. */
export async function POST(request: Request) {
  const auth = await requireStaffApi(["MANAGER"]);
  if (!auth.ok) return auth.response;

  try {
    const parsed = createSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error:
            issue?.path[0] === "password"
              ? `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
              : issue?.message || "Check the details and try again.",
        },
        { status: 400 }
      );
    }

    const username = normalizeUsername(parsed.data.username);
    const taken = await prisma.staffUser.findUnique({ where: { username } });
    if (taken) {
      return NextResponse.json({ error: "That username is already taken." }, { status: 409 });
    }

    const created = await prisma.staffUser.create({
      data: {
        restaurantId: auth.staff.restaurantId,
        name: parsed.data.name,
        username,
        passwordHash: await hashPassword(parsed.data.password),
        role: parsed.data.role,
      },
      select: { id: true, name: true, username: true, role: true, isActive: true },
    });

    return NextResponse.json({ staff: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/admin/staff error:", error);
    return NextResponse.json({ error: "Failed to create account." }, { status: 500 });
  }
}
