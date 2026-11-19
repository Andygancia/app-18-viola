/**
 * Cookie that keeps the first-access tutorial on screen between "mark done" (arrival on
 * "Resta collegato") and "Inizia". Without it any re-render of the guest layout in between (a
 * Server Action that sets cookies, such as the Face ID toggle or a Supabase session refresh)
 * would see `tutorial_done_at` set and swap the tutorial for the app before the guest is done.
 */
export const TUTORIAL_OPEN_COOKIE = "vv18-tutorial-open";

/** Long enough to finish the last two steps; short enough not to bring the tutorial back later. */
export const TUTORIAL_OPEN_MAX_AGE = 30 * 60;
