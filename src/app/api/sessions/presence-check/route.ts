import { NextResponse } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE_NAME, getSessionFromCookies, sessionEndedMessage } from "@/lib/security";
import { prisma } from "@/lib/prisma";
import { refreshTable } from "@/lib/tableFlow";

const HEARTBEAT_ACTIVITY_WINDOW_MS = 5 * 60 * 1000;

const checkSchema = z.object({
  /** Milliseconds since the guest last tapped, scrolled or typed; omitted if none since last beat. */
  lastActiveAgoMs: z.number().int().min(0).optional().nullable(),
});

/**
 * Heartbeat from the guest's phone (every ~30s while the page is open).
 * Real activity keeps a free table's OTP from changing while the guest is still
 * choosing, and the reply tells the phone whether the bill has been closed.
 */
export async function POST(request: Request) {
  try {
    const parsed = checkSchema.safeParse(await request.json().catch(() => ({})));
    const agoMs = parsed.success ? parsed.data.lastActiveAgoMs : null;
    const activityAt =
      typeof agoMs === "number" && agoMs <= HEARTBEAT_ACTIVITY_WINDOW_MS
        ? new Date(Date.now() - agoMs)
        : undefined;

    const { session, reason } = await getSessionFromCookies(undefined, { activityAt });
    if (!session) {
      const res = NextResponse.json(
        { valid: false, status: reason ?? "EXPIRED", error: sessionEndedMessage(reason) },
        { status: 401 }
      );
      res.cookies.delete(SESSION_COOKIE_NAME);
      return res;
    }

    const state = await refreshTable(session.tableId);
    const fresh = await prisma.tableSession.findUnique({
      where: { id: session.id },
      select: { isPresenceVerified: true },
    });
    await prisma.tableSession.update({ where: { id: session.id }, data: { lastHeartbeatAt: new Date() } });

    return NextResponse.json({
      valid: true,
      otpVerified: fresh?.isPresenceVerified ?? false,
      tableBooked: state?.booked ?? false,
    });
  } catch (error) {
    console.error("Presence check error:", error);
    return NextResponse.json({ valid: false, status: "ERROR" }, { status: 500 });
  }
}
