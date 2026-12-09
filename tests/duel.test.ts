import { beforeEach, describe, expect, it } from "vitest";
import crypto from "node:crypto";
import { newGuest, prisma, resetDb, seedCafe } from "./helpers";
import { createDuel, finishDuel, reportDuelScore, respondToDuel, settleDueDuels } from "@/lib/duel";
import { closeTableBill } from "@/lib/tableFlow";
import { duelPrizePoisha, maxPlausibleDuelScore, seededRandom, DUEL_COUNTDOWN_SEC } from "@/lib/duelRules";

let cafe: Awaited<ReturnType<typeof seedCafe>>;
let t2: { id: string };

async function guestRow(id: string) {
  return prisma.tableSession.findUniqueOrThrow({ where: { id }, include: { table: true } });
}

beforeEach(async () => {
  await resetDb();
  cafe = await seedCafe();
  t2 = await prisma.table.create({
    data: { restaurantId: cafe.restaurant.id, tableNumber: "T2", qrSlug: crypto.randomBytes(8).toString("base64url"), otpCode: "5678" },
  });
});

describe("duel rules", () => {
  it("the same seed gives the same road", () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(seededRandom(43)()).not.toBe(seededRandom(42)());
  });

  it("prize is a percent of the bill, capped, in whole taka", () => {
    expect(duelPrizePoisha(100_000, 10, 0)).toBe(10_000);
    expect(duelPrizePoisha(500_000, 10, 20_000)).toBe(20_000);
    expect(duelPrizePoisha(12_345, 10, 0)).toBe(1_200);
    expect(duelPrizePoisha(100_000, 0, 0)).toBe(0);
  });
});

describe("table vs table duel", () => {
  async function setUp() {
    const a = await guestRow((await newGuest(cafe.table.id, { verified: true })).id);
    const b = await guestRow((await newGuest(t2.id, { verified: true })).id);
    return { a, b };
  }

  it("a guest who hasn't entered the table code can't challenge", async () => {
    const lone = await guestRow((await newGuest(cafe.table.id)).id);
    await newGuest(t2.id, { verified: true });
    const r = await createDuel(lone, t2.id);
    expect(r).toEqual({ ok: false, error: "NOT_AT_TABLE" });
  });

  it("an empty table can't be challenged", async () => {
    const a = await guestRow((await newGuest(cafe.table.id, { verified: true })).id);
    expect(await createDuel(a, t2.id)).toEqual({ ok: false, error: "OPPONENT_NOT_PLAYING" });
  });

  it("only the challenged table can accept, and a table can't be in two duels", async () => {
    const { a, b } = await setUp();
    const d = await createDuel(a, t2.id);
    if (!d.ok) throw new Error(d.error);
    expect((await respondToDuel(a, d.duel.id, true)).ok).toBe(false);
    expect(await createDuel(b, cafe.table.id)).toEqual({ ok: false, error: "ALREADY_IN_DUEL" });
    const accepted = await respondToDuel(b, d.duel.id, true);
    expect(accepted.ok && accepted.duel.status).toBe("LIVE");
  });

  it("refuses impossible scores and picks the table with the best driver", async () => {
    const { a, b } = await setUp();
    const created = await createDuel(a, t2.id);
    if (!created.ok) throw new Error(created.error);
    const accepted = await respondToDuel(b, created.duel.id, true);
    if (!accepted.ok) throw new Error(accepted.error);
    const start = new Date(accepted.duel.startsAt!);
    const at = (sec: number) => new Date(start.getTime() + sec * 1000);

    const a2 = await guestRow((await newGuest(cafe.table.id, { verified: true })).id);
    const run = (score: number) => ({ score, distance: score * 10, laneX: 100, final: false, alias: "P" });

    // 5 000 points after 10 seconds is not possible
    expect(await reportDuelScore({ ...a, guestName: "A" }, created.duel.id, run(5000), at(10))).toEqual({
      ok: false,
      error: "IMPLAUSIBLE",
    });
    // Before the start nothing counts
    expect((await reportDuelScore({ ...a, guestName: "A" }, created.duel.id, run(10), at(-DUEL_COUNTDOWN_SEC))).ok).toBe(false);

    await reportDuelScore({ ...a, guestName: "A" }, created.duel.id, run(900), at(30));
    await reportDuelScore({ ...a2, guestName: "A2" }, created.duel.id, run(2100), at(40));
    await reportDuelScore({ ...b, guestName: "B" }, created.duel.id, run(1800), at(40));
    expect(maxPlausibleDuelScore(40)).toBeGreaterThan(2100);

    await prisma.restaurant.update({ where: { id: cafe.restaurant.id }, data: { duelDiscountPercent: 10, duelDiscountMaxPoisha: 5_000 } });
    await finishDuel(created.duel.id);
    const done = await prisma.arcadeDuel.findUniqueOrThrow({ where: { id: created.duel.id } });
    expect(done).toMatchObject({
      status: "FINISHED",
      challengerScore: 2100,
      opponentScore: 1800,
      winnerTableId: cafe.table.id,
      prizePercent: 10,
      prizeMaxPoisha: 5_000,
    });
  });

  it("an unanswered challenge expires", async () => {
    const { a } = await setUp();
    const d = await createDuel(a, t2.id);
    if (!d.ok) throw new Error(d.error);
    await settleDueDuels(cafe.restaurant.id, new Date(Date.now() + 10 * 60_000));
    expect((await prisma.arcadeDuel.findUniqueOrThrow({ where: { id: d.duel.id } })).status).toBe("EXPIRED");
  });
});

describe("duel prize on the bill", () => {
  async function wonDuel(endsAt: Date, percent = 10, maxPoisha = 0) {
    return prisma.arcadeDuel.create({
      data: {
        restaurantId: cafe.restaurant.id,
        challengerTableId: cafe.table.id,
        opponentTableId: t2.id,
        createdBySessionId: "x",
        status: "FINISHED",
        seed: 1,
        inviteExpiresAt: endsAt,
        startsAt: endsAt,
        endsAt,
        winnerTableId: cafe.table.id,
        prizePercent: percent,
        prizeMaxPoisha: maxPoisha,
      },
    });
  }

  async function servedBill(total: number) {
    const staff = await prisma.staffUser.create({
      data: { restaurantId: cafe.restaurant.id, name: "W", username: `w-${crypto.randomBytes(3).toString("hex")}`, passwordHash: "x", role: "WAITER" },
    });
    const guest = await newGuest(cafe.table.id, { verified: true });
    await prisma.order.create({
      data: {
        restaurantId: cafe.restaurant.id,
        tableId: cafe.table.id,
        sessionId: guest.id,
        orderNumber: Math.floor(Math.random() * 1e6),
        status: "SERVED",
        totalPoisha: total,
        estimatedMinutes: 10,
        estimatedReadyAt: new Date(),
        createdAt: new Date(Date.now() - 60 * 60_000),
      },
    });
    return staff;
  }

  it("takes the prize off once, and records it on the payment", async () => {
    const staff = await servedBill(150_000);
    const duel = await wonDuel(new Date(Date.now() - 10 * 60_000), 10, 10_000);
    const r = await closeTableBill(cafe.table.id, { staffId: staff.id, restaurantId: cafe.restaurant.id, method: "CASH" });
    expect(r).toMatchObject({ ok: true, amountPoisha: 140_000, discountPoisha: 10_000 });
    const payment = await prisma.payment.findFirstOrThrow();
    expect(payment).toMatchObject({ amountPoisha: 140_000, discountPoisha: 10_000 });
    expect((await prisma.arcadeDuel.findUniqueOrThrow({ where: { id: duel.id } })).prizePaymentId).toBe(payment.id);

    // The next guests at this table don't get the old prize
    const staff2 = await servedBill(50_000);
    const r2 = await closeTableBill(cafe.table.id, { staffId: staff2.id, restaurantId: cafe.restaurant.id, method: "CASH" });
    expect(r2).toMatchObject({ ok: true, amountPoisha: 50_000, discountPoisha: 0 });
  });

  it("a duel won before this visit doesn't count", async () => {
    await wonDuel(new Date(Date.now() - 5 * 60 * 60_000));
    const staff = await servedBill(100_000);
    const r = await closeTableBill(cafe.table.id, { staffId: staff.id, restaurantId: cafe.restaurant.id, method: "CARD" });
    expect(r).toMatchObject({ ok: true, amountPoisha: 100_000, discountPoisha: 0 });
  });
});
