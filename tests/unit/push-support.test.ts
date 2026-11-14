import { describe, expect, it } from "vitest";
import { getPushSupport, isIOS, pushOptInView, pushToggleState } from "@/lib/push/support";

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";

describe("isIOS", () => {
  it("true for iPhone Safari", () => expect(isIOS(IPHONE, 5)).toBe(true));
  it("true for iPadOS posing as Macintosh", () => expect(isIOS(MAC, 5)).toBe(true));
  it("false for a real Mac", () => expect(isIOS(MAC, 0)).toBe(false));
  it("false for Android Chrome", () => expect(isIOS(ANDROID, 5)).toBe(false));
});

const full = {
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  isIOS: false,
  isStandalone: false,
  permission: "default" as NotificationPermission | null,
};

describe("getPushSupport", () => {
  it("iOS outside the home screen needs install, even when APIs are missing", () => {
    expect(
      getPushSupport({
        ...full,
        isIOS: true,
        hasPushManager: false,
        hasNotification: false,
        permission: null,
      }),
    ).toBe("needs_install");
  });
  it("iOS standalone with APIs and default permission prompts", () => {
    expect(getPushSupport({ ...full, isIOS: true, isStandalone: true })).toBe("prompt");
  });
  it("Android without PushManager is unsupported", () => {
    expect(getPushSupport({ ...full, hasPushManager: false })).toBe("unsupported");
  });
  it("denied", () => {
    expect(getPushSupport({ ...full, permission: "denied" })).toBe("denied");
  });
  it("granted", () => {
    expect(getPushSupport({ ...full, permission: "granted" })).toBe("granted");
  });
});

describe("pushOptInView", () => {
  it("hidden when push is not configured, even on iOS", () => {
    expect(pushOptInView(false, "needs_install", null)).toBe("hidden");
    expect(pushOptInView(false, "prompt", null)).toBe("hidden");
  });
  it("hidden when unsupported or not yet known", () => {
    expect(pushOptInView(true, "unsupported", null)).toBe("hidden");
    expect(pushOptInView(true, null, null)).toBe("hidden");
  });
  it("install guide and denied", () => {
    expect(pushOptInView(true, "needs_install", null)).toBe("install");
    expect(pushOptInView(true, "denied", null)).toBe("denied");
  });
  it("granted shows active only with a real subscription", () => {
    expect(pushOptInView(true, "granted", true)).toBe("active");
    expect(pushOptInView(true, "granted", null)).toBe("hidden");
    expect(pushOptInView(true, "granted", false)).toBe("prompt");
  });
  it("prompt", () => expect(pushOptInView(true, "prompt", null)).toBe("prompt"));
});

describe("pushToggleState", () => {
  it("on only with a live subscription", () => {
    expect(pushToggleState("active", "granted", true)).toBe("on");
  });
  it("checking while a granted permission is re-subscribed", () => {
    expect(pushToggleState("hidden", "granted", null)).toBe("checking");
  });
  it("off when subscribing failed despite the permission", () => {
    expect(pushToggleState("prompt", "granted", false)).toBe("off");
  });
  it("off when the user can be asked", () => {
    expect(pushToggleState("prompt", "prompt", null)).toBe("off");
  });
  it("install and denied pass through", () => {
    expect(pushToggleState("install", "needs_install", null)).toBe("install");
    expect(pushToggleState("denied", "denied", null)).toBe("denied");
  });
  it("unavailable when unsupported, unconfigured or not checked yet", () => {
    expect(pushToggleState("hidden", "unsupported", null)).toBe("unavailable");
    expect(pushToggleState("hidden", null, null)).toBe("unavailable");
  });
});
