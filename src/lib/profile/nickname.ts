export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 20;

/** Trims and collapses inner whitespace runs to a single space. */
export function normalizeNickname(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function validateNickname(
  raw: string,
): { ok: true; value: string } | { ok: false; error: "length" } {
  const value = normalizeNickname(raw);
  // Count code points, like the DB's char_length.
  const length = Array.from(value).length;
  if (length < NICKNAME_MIN || length > NICKNAME_MAX) return { ok: false, error: "length" };
  return { ok: true, value };
}
