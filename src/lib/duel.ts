import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { emitCafeEvent } from "@/lib/events";
import {
  DUEL_COUNTDOWN_SEC,
  DUEL_DURATION_SEC,
  DUEL_GRACE_SEC,
  DUEL_INVITE_TTL_SEC,
  DUEL_RESULT_SHOW_SEC,
  duelPrizePoisha,
  maxPlausibleDuelScore,
  type DuelDto,
  type DuelStatus,
} from "@/lib/duelRules";

/**
 * Table-vs-table Rickshaw Rush duels.
 *
 * Flow: a guest at a booked table challenges another booked table → a guest at
 * that table accepts → both tables get the same seed and start time → every
 * phone posts its score about once a second → after the round, the table whose
 * best player scored more wins. The winner's prize (if the manager set one) is
 * taken off that table's bill when the waiter closes it.
 *
 * There is no background job: duels that ran out of time are settled lazily
 * whenever someone reads or writes duels (settleDueDuels).
 */

const OPEN_STATUSES = ["INVITED", "LIVE"] as const;

const DUEL_INCLUDE = {
  challengerTable: { select: { tableNumber: true } },
  opponentTable: { select: { tableNumber: true } },
} satisfies Prisma.ArcadeDuelInclude;

type DuelRow = Prisma.ArcadeDuelGetPayload<{ include: typeof DUEL_INCLUDE }>;

export function toDuelDto(d: DuelRow, now = new Date()): DuelDto {
  return {
    id: d.id,
    status: d.status as DuelStatus,
    seed: d.seed,
    durationSec: d.durationSec,
    inviteExpiresAt: d.inviteExpiresAt.toISOString(),
    startsAt: d.startsAt?.toISOString() ?? null,
    endsAt: d.endsAt?.toISOString() ?? null,
    challenger: { tableId: d.challengerTableId, tableNumber: d.challengerTable.tableNumber, score: d.challengerScore },
    opponent: { tableId: d.opponentTableId, tableNumber: d.opponentTable.tableNumber, score: d.opponentScore },
    winnerTableId: d.winnerTableId,
    prizePercent: d.prizePercent,
    prizeMaxPoisha: d.prizeMaxPoisha,
    serverNow: now.toISOString(),
  };
}

function announce(d: { id: string; restaurantId: string; status: string; challengerTableId: string; opponentTableId: string }, live?: Awaited<ReturnType<typeof liveState>>) {
  emitCafeEvent({
    type: "duel:updated",
    restaurantId: d.restaurantId,
    duelId: d.id,
    status: d.status,
    tableIds: [d.challengerTableId, d.opponentTableId],
    live,
  });
}

/** A table can duel when at least one phone there has entered the table code. */
async function tableIsPlaying(tableId: string, now: Date) {
  const n = await prisma.tableSession.count({
    where: { tableId, status: "ACTIVE", isPresenceVerified: true, expiresAt: { gt: now } },
  });
  return n > 0;
}

/** Best entry per table (the table's score), with that player's position for the ghost. */
async function liveState(duelId: string) {
  const entries = await prisma.arcadeDuelEntry.findMany({
    where: { duelId },
    orderBy: [{ score: "desc" }, { updatedAt: "asc" }],
  });
  const best = new Map<string, (typeof entries)[number]>();
  for (const e of entries) if (!best.has(e.tableId)) best.set(e.tableId, e);
  return [...best.values()].map((e) => ({
    tableId: e.tableId,
    score: e.score,
    distance: e.distance,
    laneX: e.laneX,
    alias: e.alias,
  }));
}

/** End invites nobody answered and rounds whose time is up. Safe to call often. */
export async function settleDueDuels(restaurantId: string, now = new Date()) {
  const expired = await prisma.arcadeDuel.findMany({
    where: { restaurantId, status: "INVITED", inviteExpiresAt: { lte: now } },
    select: { id: true, restaurantId: true, challengerTableId: true, opponentTableId: true },
  });
  for (const d of expired) {
    const r = await prisma.arcadeDuel.updateMany({ where: { id: d.id, status: "INVITED" }, data: { status: "EXPIRED" } });
    if (r.count === 1) announce({ ...d, status: "EXPIRED" });
  }

  const graceCut = new Date(now.getTime() - DUEL_GRACE_SEC * 1000);
  const due = await prisma.arcadeDuel.findMany({
    where: { restaurantId, status: "LIVE", endsAt: { lte: graceCut } },
    select: { id: true },
  });
  for (const d of due) await finishDuel(d.id);
}

/** Work out the winner and fix the prize. Only one caller can finish a duel. */
export async function finishDuel(duelId: string) {
  const duel = await prisma.arcadeDuel.findUnique({
    where: { id: duelId },
    include: { restaurant: { select: { duelDiscountPercent: true, duelDiscountMaxPoisha: true } } },
  });
  if (!duel || duel.status !== "LIVE") return;

  const live = await liveState(duelId);
  const scoreOf = (tableId: string) => live.find((l) => l.tableId === tableId)?.score ?? 0;
  const challengerScore = scoreOf(duel.challengerTableId);
  const opponentScore = scoreOf(duel.opponentTableId);
  const winnerTableId =
    challengerScore === opponentScore
      ? null
      : challengerScore > opponentScore
        ? duel.challengerTableId
        : duel.opponentTableId;
  // A draw, or a "win" where nobody drove, gets no prize
  const hasPrize = winnerTableId !== null && Math.max(challengerScore, opponentScore) > 0;

  const done = await prisma.arcadeDuel.updateMany({
    where: { id: duelId, status: "LIVE" },
    data: {
      status: "FINISHED",
      challengerScore,
      opponentScore,
      winnerTableId: hasPrize ? winnerTableId : null,
      prizePercent: hasPrize ? duel.restaurant.duelDiscountPercent : 0,
      prizeMaxPoisha: hasPrize ? duel.restaurant.duelDiscountMaxPoisha : 0,
    },
  });
  if (done.count === 1) announce({ ...duel, status: "FINISHED" }, live);
}

export type DuelError =
  | "NOT_AT_TABLE"
  | "SAME_TABLE"
  | "TABLE_NOT_FOUND"
  | "OPPONENT_NOT_PLAYING"
  | "ALREADY_IN_DUEL"
  | "OPPONENT_BUSY"
  | "NOT_FOUND"
  | "NOT_YOURS"
  | "NOT_OPEN";

export const DUEL_ERROR_MESSAGE: Record<DuelError, string> = {
  NOT_AT_TABLE: "Place an order with your table code first. Then you can duel other tables.",
  SAME_TABLE: "Pick another table to challenge.",
  TABLE_NOT_FOUND: "That table doesn't exist.",
  OPPONENT_NOT_PLAYING: "Nobody is ordering at that table right now. Pick another table.",
  ALREADY_IN_DUEL: "Your table is already in a duel. Finish it first.",
  OPPONENT_BUSY: "That table is in another duel right now. Try again in a minute.",
  NOT_FOUND: "That duel doesn't exist.",
  NOT_YOURS: "This duel is between other tables.",
  NOT_OPEN: "This duel has already started or ended.",
};

interface GuestAtTable {
  id: string;
  tableId: string;
  isPresenceVerified: boolean;
  table: { restaurantId: string };
}

async function tableInOpenDuel(tableId: string) {
  return prisma.arcadeDuel.findFirst({
    where: {
      status: { in: [...OPEN_STATUSES] },
      OR: [{ challengerTableId: tableId }, { opponentTableId: tableId }],
    },
    select: { id: true },
  });
}

export async function createDuel(
  guest: GuestAtTable,
  opponentTableId: string,
  now = new Date()
): Promise<{ ok: true; duel: DuelDto } | { ok: false; error: DuelError }> {
  const restaurantId = guest.table.restaurantId;
  if (!guest.isPresenceVerified) return { ok: false, error: "NOT_AT_TABLE" };
  if (opponentTableId === guest.tableId) return { ok: false, error: "SAME_TABLE" };
  const opponent = await prisma.table.findFirst({ where: { id: opponentTableId, restaurantId, isActive: true } });
  if (!opponent) return { ok: false, error: "TABLE_NOT_FOUND" };

  await settleDueDuels(restaurantId, now);
  if (await tableInOpenDuel(guest.tableId)) return { ok: false, error: "ALREADY_IN_DUEL" };
  if (await tableInOpenDuel(opponentTableId)) return { ok: false, error: "OPPONENT_BUSY" };
  if (!(await tableIsPlaying(opponentTableId, now))) return { ok: false, error: "OPPONENT_NOT_PLAYING" };

  const duel = await prisma.arcadeDuel.create({
    data: {
      restaurantId,
      challengerTableId: guest.tableId,
      opponentTableId,
      createdBySessionId: guest.id,
      seed: crypto.randomInt(1, 2_147_483_647),
      durationSec: DUEL_DURATION_SEC,
      inviteExpiresAt: new Date(now.getTime() + DUEL_INVITE_TTL_SEC * 1000),
    },
    include: DUEL_INCLUDE,
  });
  announce(duel);
  return { ok: true, duel: toDuelDto(duel, now) };
}

/** The other table answers. Accepting starts the countdown for both tables. */
export async function respondToDuel(
  guest: GuestAtTable,
  duelId: string,
  accept: boolean,
  now = new Date()
): Promise<{ ok: true; duel: DuelDto } | { ok: false; error: DuelError }> {
  await settleDueDuels(guest.table.restaurantId, now);
  const duel = await prisma.arcadeDuel.findFirst({ where: { id: duelId, restaurantId: guest.table.restaurantId } });
  if (!duel) return { ok: false, error: "NOT_FOUND" };
  if (duel.opponentTableId !== guest.tableId) return { ok: false, error: "NOT_YOURS" };
  if (!guest.isPresenceVerified) return { ok: false, error: "NOT_AT_TABLE" };

  const startsAt = new Date(now.getTime() + DUEL_COUNTDOWN_SEC * 1000);
  const changed = await prisma.arcadeDuel.updateMany({
    where: { id: duelId, status: "INVITED" },
    data: accept
      ? { status: "LIVE", startsAt, endsAt: new Date(startsAt.getTime() + duel.durationSec * 1000) }
      : { status: "DECLINED" },
  });
  if (changed.count !== 1) return { ok: false, error: "NOT_OPEN" };

  const fresh = await prisma.arcadeDuel.findUniqueOrThrow({ where: { id: duelId }, include: DUEL_INCLUDE });
  announce(fresh);
  return { ok: true, duel: toDuelDto(fresh, now) };
}

/** The table that sent the challenge takes it back before it is answered. */
export async function cancelDuel(guest: GuestAtTable, duelId: string) {
  const duel = await prisma.arcadeDuel.findFirst({ where: { id: duelId, restaurantId: guest.table.restaurantId } });
  if (!duel) return { ok: false as const, error: "NOT_FOUND" as const };
  if (duel.challengerTableId !== guest.tableId) return { ok: false as const, error: "NOT_YOURS" as const };
  const changed = await prisma.arcadeDuel.updateMany({ where: { id: duelId, status: "INVITED" }, data: { status: "CANCELLED" } });
  if (changed.count !== 1) return { ok: false as const, error: "NOT_OPEN" as const };
  announce({ ...duel, status: "CANCELLED" });
  return { ok: true as const };
}

export type ScoreResult =
  | { ok: true }
  | { ok: false; error: DuelError | "NOT_STARTED" | "TIME_UP" | "IMPLAUSIBLE" };

/**
 * One phone reports its run. The score only goes up; a score faster than any
 * real driver could make is refused.
 */
export async function reportDuelScore(
  guest: GuestAtTable & { guestName: string },
  duelId: string,
  input: { score: number; distance: number; laneX: number; final: boolean; alias: string },
  now = new Date()
): Promise<ScoreResult> {
  const duel = await prisma.arcadeDuel.findFirst({ where: { id: duelId, restaurantId: guest.table.restaurantId } });
  if (!duel) return { ok: false, error: "NOT_FOUND" };
  if (duel.challengerTableId !== guest.tableId && duel.opponentTableId !== guest.tableId) {
    return { ok: false, error: "NOT_YOURS" };
  }
  if (duel.status !== "LIVE" || !duel.startsAt || !duel.endsAt) return { ok: false, error: "NOT_OPEN" };
  if (now < duel.startsAt) return { ok: false, error: "NOT_STARTED" };
  if (now.getTime() > duel.endsAt.getTime() + DUEL_GRACE_SEC * 1000) return { ok: false, error: "TIME_UP" };

  // Allow a little clock drift between the phone and the server
  const elapsedSec = (now.getTime() - duel.startsAt.getTime()) / 1000 + 2;
  if (input.score > maxPlausibleDuelScore(elapsedSec)) return { ok: false, error: "IMPLAUSIBLE" };

  const existing = await prisma.arcadeDuelEntry.findUnique({
    where: { duelId_sessionId: { duelId, sessionId: guest.id } },
  });
  if (existing) {
    await prisma.arcadeDuelEntry.update({
      where: { id: existing.id },
      data: {
        // Latest score counts (a crash can lower it); a finished run is frozen
        score: existing.finished ? existing.score : input.score,
        distance: Math.max(existing.distance, input.distance),
        laneX: input.laneX,
        finished: existing.finished || input.final,
      },
    });
  } else {
    await prisma.arcadeDuelEntry.create({
      data: {
        duelId,
        sessionId: guest.id,
        tableId: guest.tableId,
        alias: input.alias,
        score: input.score,
        distance: input.distance,
        laneX: input.laneX,
        finished: input.final,
      },
    });
  }

  announce(duel, await liveState(duelId));
  if (now >= duel.endsAt) await finishDuel(duelId);
  return { ok: true };
}

/** Everything a guest's duel screen needs. */
export async function duelLobby(guest: GuestAtTable, now = new Date()) {
  const restaurantId = guest.table.restaurantId;
  await settleDueDuels(restaurantId, now);

  const showSince = new Date(now.getTime() - DUEL_RESULT_SHOW_SEC * 1000);
  const mine = { OR: [{ challengerTableId: guest.tableId }, { opponentTableId: guest.tableId }] };
  const [current, recent, tables, busy, restaurant] = await Promise.all([
    prisma.arcadeDuel.findFirst({
      where: {
        restaurantId,
        OR: [
          { status: { in: [...OPEN_STATUSES] } },
          { status: { in: ["FINISHED", "DECLINED", "EXPIRED", "CANCELLED"] }, updatedAt: { gte: showSince } },
        ],
        AND: [mine],
      },
      orderBy: { createdAt: "desc" },
      include: DUEL_INCLUDE,
    }),
    prisma.arcadeDuel.findMany({
      where: { restaurantId, status: "FINISHED", ...mine },
      orderBy: { updatedAt: "desc" },
      take: 5,
      include: DUEL_INCLUDE,
    }),
    prisma.table.findMany({
      where: { restaurantId, isActive: true },
      orderBy: { tableNumber: "asc" },
      select: {
        id: true,
        tableNumber: true,
        zone: true,
        sessions: {
          where: { status: "ACTIVE", isPresenceVerified: true, expiresAt: { gt: now } },
          select: { id: true },
          take: 1,
        },
      },
    }),
    prisma.arcadeDuel.findMany({
      where: { restaurantId, status: { in: [...OPEN_STATUSES] } },
      select: { challengerTableId: true, opponentTableId: true },
    }),
    prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { duelDiscountPercent: true, duelDiscountMaxPoisha: true },
    }),
  ]);

  const busyTables = new Set(busy.flatMap((d) => [d.challengerTableId, d.opponentTableId]));
  const live = current?.status === "LIVE" ? await liveState(current.id) : [];

  return {
    myTableId: guest.tableId,
    canDuel: guest.isPresenceVerified,
    prize: { percent: restaurant.duelDiscountPercent, maxPoisha: restaurant.duelDiscountMaxPoisha },
    tables: tables
      .filter((t) => t.id !== guest.tableId)
      .map((t) => ({
        id: t.id,
        tableNumber: t.tableNumber,
        zone: t.zone,
        playing: t.sessions.length > 0,
        busy: busyTables.has(t.id),
      })),
    current: current ? toDuelDto(current, now) : null,
    live,
    recent: recent.map((d) => toDuelDto(d, now)),
  };
}

/**
 * The best unused duel prize this table won during the current visit, worked
 * out inside the bill-closing transaction. `since` is when the visit began.
 */
export async function takeDuelPrize(
  tx: Prisma.TransactionClient,
  tableId: string,
  billPoisha: number,
  since: Date
): Promise<{ duelId: string; discountPoisha: number } | null> {
  const won = await tx.arcadeDuel.findMany({
    where: { winnerTableId: tableId, status: "FINISHED", prizePaymentId: null, prizePercent: { gt: 0 }, endsAt: { gte: since } },
    select: { id: true, prizePercent: true, prizeMaxPoisha: true },
  });
  let best: { duelId: string; discountPoisha: number } | null = null;
  for (const d of won) {
    const discountPoisha = duelPrizePoisha(billPoisha, d.prizePercent, d.prizeMaxPoisha);
    if (discountPoisha > 0 && (!best || discountPoisha > best.discountPoisha)) best = { duelId: d.id, discountPoisha };
  }
  return best;
}

/** Live duels and today's duel table for the café TV. No names except arcade aliases. */
export async function tvBoard(restaurantId: string, dayStart: Date, now = new Date()) {
  await settleDueDuels(restaurantId, now);
  const [liveDuels, invites, finishedToday, recentDone] = await Promise.all([
    prisma.arcadeDuel.findMany({ where: { restaurantId, status: "LIVE" }, include: DUEL_INCLUDE, orderBy: { startsAt: "asc" } }),
    prisma.arcadeDuel.findMany({ where: { restaurantId, status: "INVITED" }, include: DUEL_INCLUDE, orderBy: { createdAt: "asc" } }),
    prisma.arcadeDuel.findMany({
      where: { restaurantId, status: "FINISHED", endsAt: { gte: dayStart } },
      include: DUEL_INCLUDE,
    }),
    prisma.arcadeDuel.findMany({
      where: { restaurantId, status: "FINISHED" },
      include: DUEL_INCLUDE,
      orderBy: { updatedAt: "desc" },
      take: 6,
    }),
  ]);

  const live = await Promise.all(
    liveDuels.map(async (d) => ({ duel: toDuelDto(d, now), live: await liveState(d.id) }))
  );

  // Tables tonight: wins first, then total duel points
  const standings = new Map<string, { tableNumber: string; wins: number; played: number; points: number }>();
  const add = (tableNumber: string, points: number, won: boolean) => {
    const row = standings.get(tableNumber) ?? { tableNumber, wins: 0, played: 0, points: 0 };
    row.played += 1;
    row.points += points;
    if (won) row.wins += 1;
    standings.set(tableNumber, row);
  };
  for (const d of finishedToday) {
    add(d.challengerTable.tableNumber, d.challengerScore, d.winnerTableId === d.challengerTableId);
    add(d.opponentTable.tableNumber, d.opponentScore, d.winnerTableId === d.opponentTableId);
  }

  return {
    serverNow: now.toISOString(),
    live,
    invites: invites.map((d) => toDuelDto(d, now)),
    recent: recentDone.map((d) => toDuelDto(d, now)),
    standings: [...standings.values()].sort((a, b) => b.wins - a.wins || b.points - a.points).slice(0, 10),
  };
}
