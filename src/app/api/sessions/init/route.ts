import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_HOURS,
  generateRawToken,
  getClientIp,
  getSessionFromCookies,
  rateLimit,
  sessionCookieOptions,
  sha256,
  signSessionToken,
} from "@/lib/security";
import { OPEN_ORDER_STATUSES, refreshTable } from "@/lib/tableFlow";

const initSchema = z.object({
  qrSlug: z.string().min(1).max(64),
  deviceHash: z.string().min(4).max(128),
  guestName: z.string().trim().min(1).max(40).optional(),
  guestPhone: z.string().trim().max(24).optional(),
});

/** 7–15 digits, optionally starting with +, spaces and dashes allowed. */
function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^\+?[0-9\s-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return (trimmed.startsWith("+") ? "+" : "") + digits;
}

/**
 * Scanning a table QR lands here.
 *  - A phone that is already signed in at this table carries on.
 *  - Otherwise the guest first gives their name and phone number, then gets a
 *    session for this table. Browsing is open to everyone; ordering needs the
 *    table OTP from a waiter (checked in POST /api/orders).
 */
export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await rateLimit(`init:${ip}`, 40, 60);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429 });
    }

    const parsed = initSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Please check your name and phone number." }, { status: 400 });
    }
    const { qrSlug, deviceHash, guestName, guestPhone } = parsed.data;

    const table = await prisma.table.findUnique({ where: { qrSlug }, include: { restaurant: true } });
    if (!table || !table.isActive) {
      return NextResponse.json({ error: "This table QR code isn't in use." }, { status: 404 });
    }

    const state = await refreshTable(table.id);
    const tablePayload = {
      id: table.id,
      tableNumber: table.tableNumber,
      qrSlug: table.qrSlug,
      zone: table.zone,
      seats: table.seats,
    };
    const restaurantPayload = {
      id: table.restaurant.id,
      name: table.restaurant.name,
      tagline: table.restaurant.tagline,
      rushMode: table.restaurant.rushMode,
    };

    const sessionPayload = async (s: {
      id: string;
      guestName: string;
      guestPhone: string;
      isPresenceVerified: boolean;
      expiresAt: Date;
    }) => ({
      id: s.id,
      guestName: s.guestName,
      guestPhone: s.guestPhone,
      otpVerified: s.isPresenceVerified,
      expiresAt: s.expiresAt.toISOString(),
      openOrders: await prisma.order.count({
        where: { sessionId: s.id, status: { in: OPEN_ORDER_STATUSES } },
      }),
    });

    // Same phone, same table: carry on (opening the page counts as activity)
    const existing = await getSessionFromCookies(qrSlug, { activityAt: new Date() });
    if (existing.session) {
      const fresh = await prisma.tableSession.findUnique({ where: { id: existing.session.id } });
      if (fresh) {
        return NextResponse.json({
          session: await sessionPayload(fresh),
          table: tablePayload,
          restaurant: restaurantPayload,
          tableBooked: state?.booked ?? false,
        });
      }
    }

    if (!guestName || !guestPhone) {
      return NextResponse.json({
        needsProfile: true,
        table: tablePayload,
        restaurant: restaurantPayload,
      });
    }

    const phone = normalizePhone(guestPhone);
    if (!phone) {
      return NextResponse.json(
        { error: "Please enter a valid phone number (7 to 15 digits).", field: "phone" },
        { status: 400 }
      );
    }

    const rawToken = generateRawToken();
    const now = new Date();
    const created = await prisma.tableSession.create({
      data: {
        tableId: table.id,
        tokenHash: sha256(rawToken),
        deviceHash,
        guestName: guestName.replace(/\s+/g, " "),
        guestPhone: phone,
        status: "ACTIVE",
        lastHeartbeatAt: now,
        lastActivityAt: now,
        expiresAt: new Date(now.getTime() + SESSION_TTL_HOURS * 60 * 60 * 1000),
      },
    });

    const response = NextResponse.json({
      session: await sessionPayload(created),
      table: tablePayload,
      restaurant: restaurantPayload,
      tableBooked: state?.booked ?? false,
    });
    response.cookies.set(SESSION_COOKIE_NAME, signSessionToken(rawToken), sessionCookieOptions(request));
    return response;
  } catch (error) {
    console.error("Session init error:", error);
    return NextResponse.json({ error: "Couldn't open your table. Please try again." }, { status: 500 });
  }
}
