/** Words that never go on a public board or the café TV (checked without spaces or symbols). */
const BLOCKED_NAME_PARTS = [
  "fuck", "shit", "bitch", "cunt", "dick", "pussy", "nigg", "fag", "rape", "whore", "slut",
  "khanki", "chudi", "choda", "kuttarbaccha", "haramjada", "magir",
];

/** Letters, digits and single spaces only; blocked words become "PLAYER". */
export function cleanAlias(raw: string | undefined | null): string {
  const alias = (raw || "PLAYER")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 12);
  const squashed = alias.toLowerCase().replace(/[^a-z]/g, "");
  if (!alias || BLOCKED_NAME_PARTS.some((w) => squashed.includes(w))) return "PLAYER";
  return alias;
}
