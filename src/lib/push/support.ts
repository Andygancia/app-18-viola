export function isIOS(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // iPadOS 13+ reports itself as a Mac, but has a touch screen.
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

export type PushSupport = "needs_install" | "unsupported" | "denied" | "granted" | "prompt";

export function getPushSupport(env: {
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  isIOS: boolean;
  isStandalone: boolean;
  permission: NotificationPermission | null;
}): PushSupport {
  if (env.isIOS && !env.isStandalone) return "needs_install";
  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) return "unsupported";
  if (env.permission === "denied") return "denied";
  if (env.permission === "granted") return "granted";
  return "prompt";
}

export type PushOptInView = "hidden" | "install" | "denied" | "active" | "prompt";

/**
 * What the opt-in box shows. "Active" only when a subscription really exists
 * (subscribed === true); null means "still checking", false means it failed.
 */
export function pushOptInView(
  configured: boolean,
  support: PushSupport | null,
  subscribed: boolean | null,
): PushOptInView {
  if (!configured || support === null || support === "unsupported") return "hidden";
  if (support === "needs_install") return "install";
  if (support === "denied") return "denied";
  if (support === "granted") {
    if (subscribed === true) return "active";
    return subscribed === null ? "hidden" : "prompt";
  }
  return "prompt";
}

/**
 * What the "Notifiche" row shows. "on" only with a live subscription; "checking" while an
 * already-granted permission is being re-subscribed; "unavailable" hides the row.
 */
export type PushToggleState = "unavailable" | "checking" | "install" | "denied" | "on" | "off";

export function pushToggleState(
  view: PushOptInView,
  support: PushSupport | null,
  subscribed: boolean | null,
): PushToggleState {
  if (view === "active") return "on";
  if (view === "install") return "install";
  if (view === "denied") return "denied";
  if (view === "prompt") return "off";
  return support === "granted" && subscribed === null ? "checking" : "unavailable";
}
