/**
 * Bangladeshi mobile numbers, shared by the guest form and the server.
 *
 * Accepted: 01XNNNNNNNN (X = 3-9), with or without +880 / 880 in front,
 * with spaces or dashes anywhere. Stored as +8801XNNNNNNNN.
 */

const BD_MOBILE = /^01[3-9]\d{8}$/;

export function normalizeBdPhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!/^\+?[0-9\s-]+$/.test(trimmed)) return null;
  let digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("880")) digits = digits.slice(3);
  else if (trimmed.startsWith("+")) return null; // another country code
  if (digits.length === 10 && digits.startsWith("1")) digits = `0${digits}`; // +880 1XXXXXXXXX
  if (!BD_MOBILE.test(digits)) return null;
  return `+88${digits}`;
}

export function isValidBdPhone(raw: string): boolean {
  return normalizeBdPhone(raw) !== null;
}

/** +8801712345678 → 01712-345678, for staff screens. */
export function displayBdPhone(stored: string): string {
  const local = stored.startsWith("+88") ? stored.slice(3) : stored;
  return /^\d{11}$/.test(local) ? `${local.slice(0, 5)}-${local.slice(5)}` : stored;
}
