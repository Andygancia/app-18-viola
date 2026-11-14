export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 20;

/**
 * Drops control characters (control whitespace such as tab or newline becomes a space),
 * collapses whitespace runs to a single space and trims. The result always satisfies the
 * profiles_nickname_check constraint apart from the length.
 */
export function normalizeNickname(raw: string): string {
  return raw
    .replace(/\p{Cc}/gu, (c) => (/\s/.test(c) ? " " : ""))
    .replace(/\s+/g, " ")
    .trim();
}

export function validateNickname(
  raw: string,
): { ok: true; value: string } | { ok: false; error: "length" } {
  if (typeof raw !== "string") return { ok: false, error: "length" };
  const value = normalizeNickname(raw);
  // Count code points, like the DB's char_length.
  const length = Array.from(value).length;
  if (length < NICKNAME_MIN || length > NICKNAME_MAX) return { ok: false, error: "length" };
  return { ok: true, value };
}
