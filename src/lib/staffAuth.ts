import crypto from "node:crypto";
import { promisify } from "node:util";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";
import { isHttpsRequest, sha256, signSessionToken, verifySignedSessionToken } from "./security";
import { loginPath, panelAllows, type StaffPanelKey } from "./staffPanels";

/**
 * Staff authentication for the management portal.
 * Sessions live in the StaffSession table; the browser holds a signed, HttpOnly
 * cookie with a random token whose hash is stored. Every staff page and API
 * re-checks the session and role on the server (proxy.ts only does a quick
 * cookie-presence redirect).
 */

export const STAFF_COOKIE_NAME = "bb_staff_session";
export const STAFF_SESSION_HOURS = 12; // roughly one shift
export const MIN_PASSWORD_LENGTH = 8;

export const STAFF_ROLES = ["MANAGER", "WAITER", "KITCHEN"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export interface StaffIdentity {
  id: string;
  name: string;
  username: string;
  role: StaffRole;
  restaurantId: string;
}

const scrypt = promisify(crypto.scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number
) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

/** A hash that never matches, so unknown usernames take as long as wrong passwords. */
let dummyHashPromise: Promise<string> | null = null;
export function getDummyPasswordHash(): Promise<string> {
  dummyHashPromise ??= hashPassword(crypto.randomBytes(16).toString("hex"));
  return dummyHashPromise;
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === "string" && (STAFF_ROLES as readonly string[]).includes(value);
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
