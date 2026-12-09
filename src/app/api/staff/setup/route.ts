import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/security";
import {
  MIN_PASSWORD_LENGTH,
  hashPassword,
  normalizeUsername,
  setupPolicy,
  setupTokenMatches,
  startStaffSession,
} from "@/lib/staffAuth";

const setupSchema = z.object({
  name: z.string().trim().min(1).max(60),
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, "Use letters, numbers, dots, dashes or underscores."),
  password: z.string().min(MIN_PASSWORD_LENGTH).max(200),
  setupToken: z.string().max(200).optional(),
});

/**
 * First-run only: creates the first manager account while no staff accounts
 * exist, then signs them in. Once any account exists this endpoint refuses.
 *
 * On a production server it needs SETUP_TOKEN (set in the server's
 * environment, typed into the form). Without one it is switched off: run
 * `npm run create-manager` on the server instead.
 */
export async function POST(request: Request) {
  try {
    const policy = setupPolicy();
    if (policy === "disabled") {
      return NextResponse.json(
        {
          error: "Browser setup is switched off on this server. Create the first manager with `npm run create-manager`.",
          code: "SETUP_DISABLED",
        },
        { status: 403 }
      );
    }

    const rl = await rateLimit(`staff-setup:${getClientIp(request)}`, 10, 900);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many attempts. Please wait." }, { status: 429 });
    }

    const parsed = setupSchema.safeParse(await request.json().catch(() => null));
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

    if (policy === "token" && !setupTokenMatches(parsed.data.setupToken)) {
      return NextResponse.json({ error: "The setup token isn't right.", code: "SETUP_TOKEN" }, { status: 403 });
    }

    const restaurant = await prisma.restaurant.findFirst({ orderBy: { id: "asc" } });
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant is not set up yet. Run the seed first." }, { status: 404 });
    }

    const passwordHash = await hashPassword(parsed.data.password);

    // Check-and-create in one transaction so two people can't both become the first manager
    const created = await prisma.$transaction(async (tx) => {
      const existing = await tx.staffUser.count();
      if (existing > 0) return null;
      return tx.staffUser.create({
        data: {
          restaurantId: restaurant.id,
          name: parsed.data.name,
          username: normalizeUsername(parsed.data.username),
          passwordHash,
          role: "MANAGER",
        },
      });
    });

    if (!created) {
      return NextResponse.json(
        { error: "Setup is already done. Sign in with your account instead." },
        { status: 409 }
      );
    }

    const response = NextResponse.json({ staff: { name: created.name, role: created.role } });
    await startStaffSession(created.id, response, request);
    return response;
  } catch (error) {
    console.error("POST /api/staff/setup error:", error);
    return NextResponse.json({ error: "Setup failed. Please try again." }, { status: 500 });
  }
}
