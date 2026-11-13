/** Normalizes a guest name for comparison: trimmed, single spaces, lowercase, no accents. */
export function normalizeName(raw: string): string | null {
  const name = raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return name.length >= 1 && name.length <= 40 ? name : null;
}

/** A 4-digit PIN (leading zeros allowed) not in `taken`. Throws "no_pins_left" when exhausted. */
export function generatePin(taken: Set<string>, rng: () => number = Math.random): string {
  const free: string[] = [];
  for (let i = 0; i < 10000; i++) {
    const pin = String(i).padStart(4, "0");
    if (!taken.has(pin)) free.push(pin);
  }
  if (free.length === 0) throw new Error("no_pins_left");
  return free[Math.min(free.length - 1, Math.floor(rng() * free.length))];
}
