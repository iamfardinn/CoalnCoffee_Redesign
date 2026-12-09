/** The café runs on Dhaka time (UTC+6, no daylight saving). */
export const CAFE_TIME_ZONE = "Asia/Dhaka";

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/** "YYYY-MM-DD" of the given moment in Dhaka. Used for "today" (leaderboards, revenue). */
export function dhakaDayKey(at: Date = new Date()): string {
  return new Date(at.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

/** The UTC instant when the Dhaka day containing `at` started (00:00 in Dhaka). */
export function startOfDhakaDay(at: Date = new Date()): Date {
  const key = dhakaDayKey(at);
  return new Date(Date.parse(`${key}T00:00:00.000Z`) - DHAKA_OFFSET_MS);
}

/** "14:05" in Dhaka time, for printed tickets. */
export function dhakaClock(at: Date): string {
  return new Date(at.getTime() + DHAKA_OFFSET_MS).toISOString().slice(11, 16);
}
