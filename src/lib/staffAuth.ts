import crypto from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";
import { isHttpsRequest, sha256, signSessionToken, verifySignedSessionToken } from "./security";
import { loginPath, panelAllows, type StaffPanelKey } from "./staffPanels";
import { STAFF_ROLES, type StaffRole } from "./orderStatus";
import { hashPassword } from "./password";

/**
 * Staff authentication for the management portal.
 * Sessions live in the StaffSession table; the browser holds a signed, HttpOnly
 * cookie with a random token whose hash is stored. Every staff page and API
 * re-checks the session and role on the server (proxy.ts only does a quick
 * cookie-presence redirect).
 */

export const STAFF_COOKIE_NAME = "cc_staff_session";
export const STAFF_SESSION_HOURS = 12; // roughly one shift
export { STAFF_ROLES, type StaffRole } from "./orderStatus";
export { MIN_PASSWORD_LENGTH, hashPassword, verifyPassword, normalizeUsername } from "./password";

export interface StaffIdentity {
  id: string;
  name: string;
  username: string;
  role: StaffRole;
  restaurantId: string;
}

/** A hash that never matches, so unknown usernames take as long as wrong passwords. */
let dummyHashPromise: Promise<string> | null = null;
export function getDummyPasswordHash(): Promise<string> {
  dummyHashPromise ??= hashPassword(crypto.randomBytes(16).toString("hex"));
  return dummyHashPromise;
}

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === "string" && (STAFF_ROLES as readonly string[]).includes(value);
}

/**
 * Who may create the first manager account in the browser (/admin while no
 * staff accounts exist):
 *  - "token": SETUP_TOKEN is set, and the form must include it.
 *  - "open": local development without SETUP_TOKEN.
 *  - "disabled": production without SETUP_TOKEN. Use `npm run create-manager`
 *    on the server instead, so nobody on the internet can claim the café.
 */
export type SetupPolicy = "token" | "open" | "disabled";

export function setupPolicy(): SetupPolicy {
  if (process.env.SETUP_TOKEN?.trim()) return "token";
  return process.env.NODE_ENV === "production" ? "disabled" : "open";
}

/** Constant-time check of the setup token typed in the browser. */
export function setupTokenMatches(given: string | undefined): boolean {
  const expected = process.env.SETUP_TOKEN?.trim();
  if (!expected || !given) return false;
  const a = Buffer.from(sha256(given.trim()));
  const b = Buffer.from(sha256(expected));
  return crypto.timingSafeEqual(a, b);
}

/** Start a staff session and put its cookie on the response. */
export async function startStaffSession(
  staffId: string,
  response: NextResponse,
  request: Request
): Promise<void> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + STAFF_SESSION_HOURS * 60 * 60 * 1000);
  await prisma.staffSession.create({
    data: { staffId, tokenHash: sha256(rawToken), expiresAt },
  });
  response.cookies.set(STAFF_COOKIE_NAME, signSessionToken(rawToken), {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(request),
    path: "/",
    expires: expiresAt,
  });
}

/** End the current staff session (if any) and clear the cookie. */
export async function endStaffSession(response: NextResponse): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = verifySignedSessionToken(cookieStore.get(STAFF_COOKIE_NAME)?.value);
  if (rawToken) {
    await prisma.staffSession.deleteMany({ where: { tokenHash: sha256(rawToken) } });
  }
  response.cookies.delete(STAFF_COOKIE_NAME);
}

/** The signed-in staff member, or null. Memoised per request. */
export const getCurrentStaff = cache(async (): Promise<StaffIdentity | null> => {
  const cookieStore = await cookies();
  const rawToken = verifySignedSessionToken(cookieStore.get(STAFF_COOKIE_NAME)?.value);
  if (!rawToken) return null;

  const session = await prisma.staffSession.findUnique({
    where: { tokenHash: sha256(rawToken) },
    include: { staff: true },
  });
  if (!session || session.expiresAt <= new Date() || !session.staff.isActive) return null;
  if (!isStaffRole(session.staff.role)) return null;

  return {
    id: session.staff.id,
    name: session.staff.name,
    username: session.staff.username,
    role: session.staff.role,
    restaurantId: session.staff.restaurantId,
  };
});

/**
 * For Route Handlers. Usage:
 *   const auth = await requireStaffApi(["MANAGER"]);
 *   if (!auth.ok) return auth.response;
 */
export async function requireStaffApi(
  roles: readonly StaffRole[] = STAFF_ROLES
): Promise<{ ok: true; staff: StaffIdentity } | { ok: false; response: NextResponse }> {
  const staff = await getCurrentStaff();
  if (!staff) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Please sign in again.", code: "STAFF_AUTH_REQUIRED" },
        { status: 401 }
      ),
    };
  }
  if (!roles.includes(staff.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Your staff role doesn't have access to this.", code: "STAFF_FORBIDDEN" },
        { status: 403 }
      ),
    };
  }
  return { ok: true, staff };
}

/**
 * For Server Components of a staff panel: anyone not signed in with a role that
 * belongs on this panel is sent to the panel's own sign-in page.
 */
export async function requireStaffPage(panel: StaffPanelKey): Promise<StaffIdentity> {
  const staff = await getCurrentStaff();
  if (!staff || !panelAllows(panel, staff.role)) redirect(loginPath(panel));
  return staff;
}
