export type MotionPref = "reduced" | "full";

/** "reduced", "full", or absent (follow the phone's reduced-motion setting). */
const KEY = "vv18-motion";
const OS_QUERY = "(prefers-reduced-motion: reduce)";

/** What applies: the guest's choice when there is one, otherwise the phone's setting. */
export function resolveMotion(pref: MotionPref | null, osReduced: boolean): MotionPref {
  return pref ?? (osReduced ? "reduced" : "full");
}

/** The guest's saved choice, or null to follow the phone. Never throws. */
export function getMotionPref(): MotionPref | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "reduced" || v === "full" ? v : null;
  } catch {
    // No storage (server, private mode, blocked site data).
    return null;
  }
}

/** Saves the choice and applies it at once through `data-motion` on <html>. Never throws. */
export function setMotionPref(v: MotionPref): void {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    // Without storage the choice only lasts for this visit.
  }
  try {
    document.documentElement.dataset.motion = v;
  } catch {
    // Server: nothing to update.
  }
}

/**
 * True when animations must stay still. Reads `data-motion` on <html> (set before paint by
 * MOTION_SCRIPT); without it, resolves the saved choice and the phone's setting. False on
 * the server.
 */
export function isReducedMotion(): boolean {
  try {
    const attr = document.documentElement.dataset.motion;
    if (attr === "reduced" || attr === "full") return attr === "reduced";
    return resolveMotion(getMotionPref(), matchMedia(OS_QUERY).matches) === "reduced";
  } catch {
    return false;
  }
}

/**
 * Inline script for the root layout's <head>: sets `data-motion` on <html> before the first
 * paint, with the same rule as resolveMotion. If anything fails (no matchMedia) the attribute
 * stays absent and the CSS variants fall back to the media query.
 */
export const MOTION_SCRIPT = `(function(){var p=null;try{p=localStorage.getItem("${KEY}")}catch(e){}try{document.documentElement.dataset.motion=p==="reduced"||p==="full"?p:matchMedia("${OS_QUERY}").matches?"reduced":"full"}catch(e){}})()`;
