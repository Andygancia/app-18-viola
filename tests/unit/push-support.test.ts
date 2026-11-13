import { describe, expect, it } from "vitest";
import { getPushSupport, isIOS } from "@/lib/push/support";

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
