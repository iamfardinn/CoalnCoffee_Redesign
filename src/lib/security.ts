import crypto from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "./prisma";
import { store } from "./redis";

export const SESSION_COOKIE_NAME = "bb_table_session";
/** A guest's phone stays signed in to its table for one visit; closing the bill ends it sooner. */
export const SESSION_TTL_HOURS = 12;
export const DEFAULT_IDLE_UNLOCK_MINUTES = 10;
export const MIN_IDLE_UNLOCK_MINUTES = 3;
export const MAX_IDLE_UNLOCK_MINUTES = 60;

/** Record guest activity for a session (never moves the time backwards). */
export async function touchSessionActivity(sessionId: string, at: Date = new Date()) {
  await prisma.tableSession.updateMany({
    where: { id: sessionId, lastActivityAt: { lt: at } },
    data: { lastActivityAt: at },
  });
}

function getSecret(): string {
  return process.env.SESSION_SECRET || "byte-and-brew-dev-fallback-secret-key";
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

export function generateFourDigitPin(): string {
  return String(crypto.randomInt(1000, 10000));
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    return xff.split(",")[0].trim();
  }
  return request.headers.get("x-real-ip")?.trim() || "127.0.0.1";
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
  if (session.status === "REVOKED") return { session: null, reason: "SESSION_REVOKED" as const };
  if (session.status !== "ACTIVE" || session.expiresAt <= new Date()) {
    if (session.status === "ACTIVE") {
      await prisma.tableSession.update({ where: { id: session.id }, data: { status: "EXPIRED" } });
    }
    return { session: null, reason: "SESSION_EXPIRED" as const };
  }

  if (options.activityAt) await touchSessionActivity(session.id, options.activityAt);
  return { session, reason: null };
}

/** Guest-facing explanation for why a table session is no longer usable. */
export function sessionEndedMessage(reason: string | null | undefined): string {
  switch (reason) {
    case "SESSION_REVOKED":
      return "Your bill has been closed. Thanks for visiting! Scan the table QR again if you'd like to order more.";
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
