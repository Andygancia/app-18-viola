const KEY = "vv18-leaderboard-revealed";
/** Session copy: when storage throws, the intro still shows at most once per page session. */
let memory = false;

/** Whether this device has already seen the "CLASSIFICA SBLOCCATA" intro. Never throws. */
export function hasRevealed(): boolean {
  if (memory) return true;
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    // No storage (server, private mode, blocked site data).
    return false;
  }
}

/** Remembers the intro as shown on this device. Never throws. */
export function markRevealed(): void {
  memory = true;
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // Without storage the intro may come back on the next page load; nothing breaks.
  }
}
