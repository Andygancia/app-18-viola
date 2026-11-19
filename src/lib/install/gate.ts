import { isIOS } from "@/lib/push/support";

export type InstallPlatform =
  | "ios-safari"
  | "ios-chrome"
  | "ios-other"
  | "android-chrome"
  | "android-other"
  | "desktop";

const SKIP_KEY = "vv18-install-skip";
const EXEMPT_KEY = "vv18-install-exempt";
const STAFF_KEY = "vv18-install-staff";

export function detectPlatform(userAgent: string, maxTouchPoints: number): InstallPlatform {
  if (isIOS(userAgent, maxTouchPoints)) {
    if (/CriOS/.test(userAgent)) return "ios-chrome";
    if (/FxiOS|EdgiOS|Instagram|FBAN|FBAV|FB_IAB|Messenger|Line\/|Telegram|GSA\//.test(userAgent)) {
      return "ios-other";
    }
    if (!/Safari\//.test(userAgent)) return "ios-other";
    return "ios-safari";
  }
  if (/Android/.test(userAgent)) {
    const isChrome =
      /Chrome\//.test(userAgent) &&
      !/SamsungBrowser|Firefox|EdgA|OPR|Instagram|FBAN|FBAV|; wv\)/.test(userAgent);
    return isChrome ? "android-chrome" : "android-other";
  }
  return "desktop";
}

/** Paths where the install gate never shows: staff access, host tools, offline page. */
export function isExemptPath(pathname: string): boolean {
  return /^\/(accesso|host)(\/|$)/.test(pathname) || pathname === "/offline";
}

export function shouldShowGate(s: {
  platform: InstallPlatform;
  standalone: boolean;
  pathname: string;
  skipped: boolean;
  exempt: boolean;
  staffPending: boolean;
}): boolean {
  if (s.standalone || s.platform === "desktop") return false;
  if (isExemptPath(s.pathname)) return false;
  if (s.skipped || s.exempt) return false;
  // A staff member heading to the login page is let through until they reach the app.
  if (s.staffPending && s.pathname === "/login") return false;
  return true;
}

function readKey(storage: () => Storage, key: string): boolean {
  try {
    return storage().getItem(key) !== null;
  } catch {
    // No storage (server, private mode, blocked site data).
    return false;
  }
}

function writeKey(storage: () => Storage, key: string): void {
  try {
    storage().setItem(key, "1");
  } catch {
    // Without storage the exit lasts only for the current page session.
  }
}

export function readFlags(): { skipped: boolean; exempt: boolean; staffPending: boolean } {
  return {
    skipped: readKey(() => localStorage, SKIP_KEY),
    exempt: readKey(() => localStorage, EXEMPT_KEY),
    staffPending: readKey(() => sessionStorage, STAFF_KEY),
  };
}

export function markSkipped(): void {
  writeKey(() => localStorage, SKIP_KEY);
}

export function markExempt(): void {
  writeKey(() => localStorage, EXEMPT_KEY);
}

export function markStaffPending(): void {
  writeKey(() => sessionStorage, STAFF_KEY);
}
