import crypto from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "./prisma";
import { store } from "./redis";

export const SESSION_COOKIE_NAME = "cc_table_session";
/** A guest's phone stays signed in to its table for one visit; closing the bill ends it sooner. */
export const SESSION_TTL_HOURS = 12;
export const DEFAULT_IDLE_UNLOCK_MINUTES = 10;
export const MIN_IDLE_UNLOCK_MINUTES = 3;
export const MAX_IDLE_UNLOCK_MINUTES = 60;
/**
 * A guest phone that hasn't sent a heartbeat (the open page sends one every
 * 30 s) for this long is signed out, so someone who left can't order from home.
 */
export const GUEST_SILENT_EXPIRE_MINUTES = 45;
/** verificationMethod of a guest session that was signed out for wrong table codes */
export const OTP_LOCKOUT = "OTP_LOCKOUT";

/** Record guest activity for a session (never moves the time backwards). */
export async function touchSessionActivity(sessionId: string, at: Date = new Date()) {
  await prisma.tableSession.updateMany({
    where: { id: sessionId, lastActivityAt: { lt: at } },
    data: { lastActivityAt: at },
  });
}

const DEV_FALLBACK_SECRET = "coal-and-coffee-dev-only-secret";

/**
 * The key that signs session cookies. A production server must have its own
 * SESSION_SECRET: it refuses to sign or check cookies with a known key.
 */
function getSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET is missing. Set it to a long random value before starting the server.");
  }
  return DEV_FALLBACK_SECRET;
}

export function sha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function signSessionToken(rawToken: string): string {
  const sig = crypto.createHmac("sha256", getSecret()).update(rawToken).digest("hex");
  return `${rawToken}.${sig}`;
}

export function verifySignedSessionToken(cookieVal: string | undefined): string | null {
  if (!cookieVal) return null;
  const parts = cookieVal.split(".");
  if (parts.length !== 2) return null;
  const [rawToken, providedSig] = parts;
  if (!rawToken || !providedSig) return null;

  const expectedSig = crypto.createHmac("sha256", getSecret()).update(rawToken).digest("hex");

  const a = Buffer.from(providedSig, "hex");
  const b = Buffer.from(expectedSig, "hex");
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;

  return rawToken;
}

export function generateRawToken(): string {
  return crypto.randomBytes(24).toString("hex");
}

/**
 * The caller's IP, for rate limits.
 *
 * A client can put anything in X-Forwarded-For, so its first value is never
 * trusted. Set TRUSTED_IP_HEADER to the header your own proxy overwrites
 * (for example "x-real-ip" behind Nginx, or "cf-connecting-ip" behind
 * Cloudflare). Without it, the last X-Forwarded-For value is used: that one is
 * added by the nearest proxy, not typed by the client.
 */
export function getClientIp(request: Request): string {
  const trusted = process.env.TRUSTED_IP_HEADER?.trim().toLowerCase();
  if (trusted) {
    const value = request.headers.get(trusted)?.trim();
    if (value) return value;
  }
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "local";
}

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<{ allowed: boolean; remaining: number; count: number }> {
  const count = await store.incrWithExpiry(`rl:${key}`, windowSeconds);
  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    count,
  };
}

/**
 * Resolve the caller's table session from its signed cookie.
 * Pass `activityAt` to record guest activity (it keeps a free table's code from
 * changing while the guest is still browsing).
 */
export async function getSessionFromCookies(
  expectedQrSlug?: string,
  options: { activityAt?: Date } = {}
) {
  const cookieStore = await cookies();
  const rawToken = verifySignedSessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!rawToken) return { session: null, reason: "MISSING_OR_INVALID_TOKEN" as const };

  const session = await prisma.tableSession.findUnique({
    where: { tokenHash: sha256(rawToken) },
    include: { table: { include: { restaurant: true } } },
  });

  if (!session) return { session: null, reason: "SESSION_NOT_FOUND" as const };
  if (expectedQrSlug && session.table.qrSlug !== expectedQrSlug) {
    return { session: null, reason: "TABLE_MISMATCH" as const };
  }
  if (!session.table.isActive) return { session: null, reason: "TABLE_INACTIVE" as const };
  if (session.status === "REVOKED") {
    return {
      session: null,
      reason: session.verificationMethod === OTP_LOCKOUT ? ("OTP_LOCKED" as const) : ("SESSION_REVOKED" as const),
    };
  }
  // A phone that stopped checking in (page closed, guest left) can't keep ordering
  const silentTooLong = Date.now() - session.lastHeartbeatAt.getTime() > GUEST_SILENT_EXPIRE_MINUTES * 60_000;
  if (session.status !== "ACTIVE" || session.expiresAt <= new Date() || silentTooLong) {
    if (session.status === "ACTIVE") {
      await prisma.tableSession.update({ where: { id: session.id }, data: { status: "EXPIRED" } });
    }
    return { session: null, reason: "SESSION_EXPIRED" as const };
  }

  if (options.activityAt) await touchSessionActivity(session.id, options.activityAt);
  return { session, reason: null };
}

/**
 * The id of the table session this browser's cookie belongs to, whatever its
 * status. Used only to check who owns an order before showing it, so a guest
 * can still see their receipt after the bill is closed.
 */
export async function getCookieSessionId(): Promise<string | null> {
  const cookieStore = await cookies();
  const rawToken = verifySignedSessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!rawToken) return null;
  const session = await prisma.tableSession.findUnique({
    where: { tokenHash: sha256(rawToken) },
    select: { id: true },
  });
  return session?.id ?? null;
}

/** Guest-facing explanation for why a table session is no longer usable. */
export function sessionEndedMessage(reason: string | null | undefined): string {
  switch (reason) {
    case "SESSION_REVOKED":
      return "Your bill has been closed. Thanks for visiting! Scan the table QR again if you'd like to order more.";
    case "OTP_LOCKED":
      return "Too many wrong table codes from this phone. Please ask your waiter for help.";
    case "TABLE_MISMATCH":
      return "You're signed in at a different table. Scan the QR on the table you're sitting at.";
    default:
      return "Your table visit has ended. Please scan the QR code on your table again.";
  }
}

export function isHttpsRequest(request?: Request): boolean {
  if (!request) return false;
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  return request.url.startsWith("https://");
}

export function sessionCookieOptions(request?: Request) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "strict" as const,
    secure: isHttpsRequest(request),
    path: "/",
    expires: new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000),
  };
}
