/**
 * Money helpers. Every amount in the database and the API is whole poisha
 * (1 taka = 100 poisha), so sums never pick up floating-point errors.
 *
 * Formatting is done by hand rather than with Intl.NumberFormat("en-BD"):
 * Node prints "BDT 650" while browsers print "৳650", and that difference
 * breaks server-rendered pages. This gives the same text everywhere.
 */

export const POISHA_PER_TAKA = 100;

/** Highest price a single menu item may have (৳50,000). */
export const MAX_ITEM_PRICE_TAKA = 50_000;

export function takaToPoisha(taka: number): number {
  return Math.round(taka * POISHA_PER_TAKA);
}

export function poishaToTaka(poisha: number): number {
  return poisha / POISHA_PER_TAKA;
}

/** Bangladeshi digit grouping: 1,23,456 */
function groupLakh(n: number): string {
  const s = String(Math.abs(Math.trunc(n)));
  if (s.length <= 3) return s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

/** "৳650", "৳1,250", "৳1,23,456". Rounds to whole taka. */
export function formatTaka(poisha: number): string {
  const taka = Math.round(poisha / POISHA_PER_TAKA);
  return `${taka < 0 ? "-" : ""}৳${groupLakh(taka)}`;
}
