/**
 * Cookie that keeps the guests' first-access tutorial on screen between "mark done" (arrival on
 * "Resta collegato") and "Inizia". Without it any re-render of the guest layout in between (a
 * Server Action that sets cookies, such as the Face ID toggle or a Supabase session refresh)
 * would see `tutorial_done_at` set and swap the tutorial for the app before the guest is done.
 *
 * The browser sets and clears it (not a Server Action): the request that marks the tutorial done
 * must already carry it, and a cookie change inside an action would itself re-render the page.
 * It holds nothing sensitive.
 */
export const TUTORIAL_OPEN_COOKIE = "vv18-tutorial-open";

/** Long enough to finish the last two steps; short enough not to bring the tutorial back later. */
const MAX_AGE = 30 * 60;

/** Client only: sets or clears the latch. Never throws. */
export function setTutorialOpen(open: boolean): void {
  try {
    document.cookie = `${TUTORIAL_OPEN_COOKIE}=${open ? "1" : ""}; path=/; max-age=${open ? MAX_AGE : 0}; samesite=lax`;
  } catch {
    // No document (server) or cookies blocked: the tutorial then relies on tutorial_done_at alone.
  }
}
