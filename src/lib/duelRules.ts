/**
 * Rickshaw Rush duel rules, shared by the server and the guest's phone.
 * Safe to import in client components (no database access here).
 */

/** Length of one duel round */
export const DUEL_DURATION_SEC = 90;
/** Countdown on both phones before the round starts */
export const DUEL_COUNTDOWN_SEC = 6;
/** An unanswered challenge expires after this long */
export const DUEL_INVITE_TTL_SEC = 120;
/** Late score messages are still taken this long after the round ends */
export const DUEL_GRACE_SEC = 6;
/** A finished duel stays on the phones' screens this long */
export const DUEL_RESULT_SHOW_SEC = 120;

/** Points lost when a duel driver crashes (there are no lives in a duel) */
export const DUEL_CRASH_PENALTY = 120;

/**
 * Highest believable duel score after `elapsedSec` seconds of driving.
 * A strong run makes about 40–60 points a second; anything far above is faked.
 */
export function maxPlausibleDuelScore(elapsedSec: number): number {
  const t = Math.max(0, Math.min(elapsedSec, DUEL_DURATION_SEC));
  return Math.round(400 + 110 * t);
}

/** Bill discount for a duel win: percent of the bill, capped. */
export function duelPrizePoisha(billPoisha: number, percent: number, maxPoisha: number): number {
  if (percent <= 0 || billPoisha <= 0) return 0;
  const raw = Math.floor((billPoisha * percent) / 100);
  const capped = maxPoisha > 0 ? Math.min(raw, maxPoisha) : raw;
  // Round down to whole taka so the bill stays a clean number
  return Math.max(0, Math.floor(capped / 100) * 100);
}

/** Small, fast seeded random generator (mulberry32). Same seed → same road on both phones. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type DuelStatus = "INVITED" | "LIVE" | "FINISHED" | "DECLINED" | "EXPIRED" | "CANCELLED";

export interface DuelSide {
  tableId: string;
  tableNumber: string;
  score: number;
}

/** What a guest phone (and the café TV) gets about a duel */
export interface DuelDto {
  id: string;
  status: DuelStatus;
  seed: number;
  durationSec: number;
  inviteExpiresAt: string;
  startsAt: string | null;
  endsAt: string | null;
  challenger: DuelSide;
  opponent: DuelSide;
  winnerTableId: string | null;
  prizePercent: number;
  prizeMaxPoisha: number;
  /** Server clock, so phones can line up the countdown */
  serverNow: string;
}
