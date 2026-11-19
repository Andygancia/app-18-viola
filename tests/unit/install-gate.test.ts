import { afterEach, describe, expect, it, vi } from "vitest";
import {
  detectPlatform,
  isExemptPath,
  markExempt,
  markSkipped,
  markStaffPending,
  readFlags,
  shouldShowGate,
} from "@/lib/install/gate";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.153 Mobile/15E148 Safari/604.1";
const IPHONE_INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21F90 Instagram 340.0.0.28.101 (iPhone14,5; iOS 17_5; it_IT; it; scale=3.00; 1170x2532; 600846122)";
const IPAD_AS_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.122 Mobile Safari/537.36";
const ANDROID_SAMSUNG =
  "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36";
const ANDROID_WEBVIEW =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UP1A.231105.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/126.0.6478.122 Mobile Safari/537.36";
const WINDOWS_CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

describe("detectPlatform", () => {
  it("detects iPhone Safari", () => {
    expect(detectPlatform(IPHONE_SAFARI, 5)).toBe("ios-safari");
  });
  it("detects iPhone Chrome", () => {
    expect(detectPlatform(IPHONE_CHROME, 5)).toBe("ios-chrome");
  });
  it("detects in-app browsers on iPhone as ios-other", () => {
    expect(detectPlatform(IPHONE_INSTAGRAM, 5)).toBe("ios-other");
  });
  it("detects iPadOS (Macintosh UA with touch) as ios-safari", () => {
    expect(detectPlatform(IPAD_AS_MAC, 5)).toBe("ios-safari");
  });
  it("treats a Macintosh UA without touch as desktop", () => {
    expect(detectPlatform(IPAD_AS_MAC, 0)).toBe("desktop");
  });
  it("detects Android Chrome", () => {
    expect(detectPlatform(ANDROID_CHROME, 5)).toBe("android-chrome");
  });
  it("detects Samsung Internet as android-other", () => {
    expect(detectPlatform(ANDROID_SAMSUNG, 5)).toBe("android-other");
  });
  it("detects Android WebView as android-other", () => {
    expect(detectPlatform(ANDROID_WEBVIEW, 5)).toBe("android-other");
  });
  it("detects Windows Chrome as desktop", () => {
    expect(detectPlatform(WINDOWS_CHROME, 0)).toBe("desktop");
  });
});

describe("isExemptPath", () => {
  it.each(["/accesso", "/accesso/presenti", "/host", "/host/info", "/offline"])("exempts %s", (p) => {
    expect(isExemptPath(p)).toBe(true);
  });
  it.each(["/login", "/home", "/hostess", "/hostx", "/accessori"])("does not exempt %s", (p) => {
    expect(isExemptPath(p)).toBe(false);
  });
});

describe("shouldShowGate", () => {
  const base = {
    platform: "ios-safari" as const,
    standalone: false,
    pathname: "/login",
    skipped: false,
    exempt: false,
    staffPending: false,
  };
  it("shows on iOS Safari, not installed, no flags", () => {
    expect(shouldShowGate(base)).toBe(true);
  });
  it.each(["ios-chrome", "ios-other", "android-chrome", "android-other"] as const)("shows on %s", (platform) => {
    expect(shouldShowGate({ ...base, platform })).toBe(true);
  });
  it("hides when standalone", () => {
    expect(shouldShowGate({ ...base, standalone: true })).toBe(false);
  });
  it("hides on desktop", () => {
    expect(shouldShowGate({ ...base, platform: "desktop" })).toBe(false);
  });
  it("hides on exempt paths", () => {
    expect(shouldShowGate({ ...base, pathname: "/host/info" })).toBe(false);
  });
  it("hides when skipped", () => {
    expect(shouldShowGate({ ...base, skipped: true })).toBe(false);
  });
  it("hides when exempt", () => {
    expect(shouldShowGate({ ...base, exempt: true })).toBe(false);
  });
  it("staffPending hides on /login but shows on /home", () => {
    expect(shouldShowGate({ ...base, staffPending: true })).toBe(false);
    expect(shouldShowGate({ ...base, staffPending: true, pathname: "/home" })).toBe(true);
  });
});

describe("storage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const throwing = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  };

  it("never throws and reads all false when storage is unavailable", () => {
    vi.stubGlobal("localStorage", throwing);
    vi.stubGlobal("sessionStorage", throwing);
    expect(readFlags()).toEqual({ skipped: false, exempt: false, staffPending: false });
    expect(() => markSkipped()).not.toThrow();
    expect(() => markExempt()).not.toThrow();
    expect(() => markStaffPending()).not.toThrow();
  });

  it("round-trips flags through storage with the agreed keys", () => {
    const make = () => {
      const m = new Map<string, string>();
      return {
        m,
        getItem: (k: string) => m.get(k) ?? null,
        setItem: (k: string, v: string) => void m.set(k, v),
        removeItem: (k: string) => void m.delete(k),
      };
    };
    const local = make();
    const session = make();
    vi.stubGlobal("localStorage", local);
    vi.stubGlobal("sessionStorage", session);
    expect(readFlags()).toEqual({ skipped: false, exempt: false, staffPending: false });
    markSkipped();
    markExempt();
    markStaffPending();
    expect(local.m.has("vv18-install-skip")).toBe(true);
    expect(local.m.has("vv18-install-exempt")).toBe(true);
    expect(session.m.has("vv18-install-staff")).toBe(true);
    expect(readFlags()).toEqual({ skipped: true, exempt: true, staffPending: true });
  });
});
