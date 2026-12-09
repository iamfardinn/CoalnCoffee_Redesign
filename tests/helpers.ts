import crypto from "node:crypto";
import { vi } from "vitest";

/**
 * Test helpers for calling Route Handlers directly.
 *
 * next/headers cookies() only works inside a Next.js request, so tests replace
 * it with a simple cookie jar: `asGuest(...)` / `asStaff(...)` choose which
 * signed cookie the next request carries.
 */
const jar = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    has: (name: string) => jar.has(name),
    set: () => {},
    delete: () => {},
  }),
  headers: async () => new Headers(),
}));

import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE_NAME, generateRawToken, sha256, signSessionToken } from "@/lib/security";
import { STAFF_COOKIE_NAME } from "@/lib/staffAuth";

export { prisma };

export function clearCookies() {
  jar.clear();
}

export async function resetDb() {
  await prisma.arcadeDuelEntry.deleteMany();
  await prisma.arcadeDuel.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.tableSession.deleteMany();
  await prisma.staffSession.deleteMany();
  await prisma.staffUser.deleteMany();
  await prisma.arcadeScore.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.table.deleteMany();
  await prisma.restaurant.deleteMany();
  jar.clear();
}

const slug = () => crypto.randomBytes(8).toString("base64url");

/** One restaurant with one table (known code 1234) and two dishes. */
export async function seedCafe() {
  const restaurant = await prisma.restaurant.create({ data: { name: "Test Café" } });
  const table = await prisma.table.create({
    data: { restaurantId: restaurant.id, tableNumber: "T1", qrSlug: slug(), otpCode: "1234", otpIssuedAt: new Date() },
  });
  const burger = await prisma.menuItem.create({
    data: {
      restaurantId: restaurant.id,
      name: "Burger",
      category: "Mains",
      pricePoisha: 69000,
      station: "GRILL",
      basePrepMinutes: 12,
      stockQuantity: 5,
    },
  });
  const tea = await prisma.menuItem.create({
    data: { restaurantId: restaurant.id, name: "Tea", category: "Drinks", pricePoisha: 5000, station: "BEVERAGE", stockQuantity: null },
  });
  return { restaurant, table, burger, tea };
}

let phoneSeq = 0;

/** A signed-in guest phone at the table. Returns the session id. */
export async function newGuest(tableId: string, opts: { verified?: boolean; name?: string } = {}) {
  phoneSeq += 1;
  const raw = generateRawToken();
  const now = new Date();
  const session = await prisma.tableSession.create({
    data: {
      tableId,
      tokenHash: sha256(raw),
      guestName: opts.name ?? "Guest",
      guestPhone: `+88017${String(10000000 + phoneSeq).slice(-8)}`,
      isPresenceVerified: opts.verified ?? false,
      expiresAt: new Date(now.getTime() + 12 * 3600_000),
      lastHeartbeatAt: now,
      lastActivityAt: now,
    },
  });
  return { id: session.id, cookie: signSessionToken(raw) };
}

export function asGuest(guest: { cookie: string }) {
  jar.delete(STAFF_COOKIE_NAME);
  jar.set(SESSION_COOKIE_NAME, guest.cookie);
}

export async function newStaff(restaurantId: string, role: "MANAGER" | "WAITER" | "KITCHEN") {
  const staff = await prisma.staffUser.create({
    data: {
      restaurantId,
      name: role,
      username: `${role.toLowerCase()}-${crypto.randomBytes(3).toString("hex")}`,
      passwordHash: "scrypt$00$00",
      role,
    },
  });
  const raw = crypto.randomBytes(32).toString("hex");
  await prisma.staffSession.create({
    data: { staffId: staff.id, tokenHash: sha256(raw), expiresAt: new Date(Date.now() + 3600_000) },
  });
  return { id: staff.id, cookie: signSessionToken(raw) };
}

export function asStaff(staff: { cookie: string }) {
  jar.delete(SESSION_COOKIE_NAME);
  jar.set(STAFF_COOKIE_NAME, staff.cookie);
}

export function jsonRequest(url: string, body: unknown, method = "POST", ip = "10.0.0.1") {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
}

export const idParams = (id: string) => ({ params: Promise.resolve({ id }) });
