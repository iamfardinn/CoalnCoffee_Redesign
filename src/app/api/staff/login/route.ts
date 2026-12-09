import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/security";
import { store } from "@/lib/redis";
import {
  getDummyPasswordHash,
  isStaffRole,
  normalizeUsername,
  startStaffSession,
  verifyPassword,
} from "@/lib/staffAuth";
import { STAFF_PANELS, homePanelFor, panelAllows, roleLabel } from "@/lib/staffPanels";

const loginSchema = z.object({
  username: z.string().trim().min(1).max(40),
  password: z.string().min(1).max(200),
  /** Which panel is signing in: accounts of another role are turned away */
  panel: z.enum(["waiter", "kitchen", "admin"]).optional(),
});

export async function POST(request: Request) {
  try {
    const parsed = loginSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter your username and password." }, { status: 400 });
    }
    const username = normalizeUsername(parsed.data.username);

    // Slow down password guessing. Each try is counted before the password is
    // checked, so parallel guesses can't slip past the limit. The tight limit is
    // per account AND network, so someone guessing from outside can't lock the
    // real waiter out on the café Wi-Fi; a looser per-account limit stops
    // guessing spread over many networks.
    const ip = getClientIp(request);
    const userIpKey = `staff-login:try:${username}:${ip}`;
    const byIp = await rateLimit(`staff-login:ip:${ip}`, 40, 900);
    const byUserIp = await rateLimit(userIpKey, 8, 900);
    const byUser = await rateLimit(`staff-login:user:${username}`, 30, 900);
    if (!byIp.allowed || !byUserIp.allowed || !byUser.allowed) {
      return NextResponse.json(
        { error: "Too many sign-in attempts. Wait 15 minutes or ask a manager." },
        { status: 429 }
      );
    }

    const staff = await prisma.staffUser.findUnique({ where: { username } });
    const passwordOk = await verifyPassword(
      parsed.data.password,
      staff?.passwordHash ?? (await getDummyPasswordHash())
    );
    // A right password clears this device's count, so typos earlier in the shift don't add up
    if (staff && passwordOk) await store.del(`rl:${userIpKey}`);

    if (!staff || !passwordOk || !staff.isActive) {
      return NextResponse.json(
        {
          error:
            staff && passwordOk && !staff.isActive
              ? "This account has been switched off. Ask a manager."
              : "Wrong username or password.",
        },
        { status: 401 }
      );
    }

    const panel = parsed.data.panel;
    if (panel && isStaffRole(staff.role) && !panelAllows(panel, staff.role)) {
      const home = STAFF_PANELS[homePanelFor(staff.role)];
      return NextResponse.json(
        {
          error: `This is a ${roleLabel(staff.role).toLowerCase()} account, so it can't open the ${STAFF_PANELS[panel].name.toLowerCase()}. Sign in at ${home.path} instead.`,
          code: "WRONG_PANEL",
          panelPath: home.path,
        },
        { status: 403 }
      );
    }

    const response = NextResponse.json({
      staff: { name: staff.name, role: staff.role },
    });
    await startStaffSession(staff.id, response, request);
    return response;
  } catch (error) {
    console.error("POST /api/staff/login error:", error);
    return NextResponse.json({ error: "Sign-in failed. Please try again." }, { status: 500 });
  }
}
