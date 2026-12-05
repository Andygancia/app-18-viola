import { describe, expect, it } from "vitest";
import { isAllowedPushEndpoint } from "@/lib/push/endpoints";

describe("isAllowedPushEndpoint", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/x",
    "https://web.push.apple.com/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=x",
    "https://android.googleapis.com/gcm/send/x",
  ])("allows %s", (u) => expect(isAllowedPushEndpoint(u)).toBe(true));

  it.each([
    "http://fcm.googleapis.com/x",
    "https://evil.com/fcm.googleapis.com",
    "https://fcm.googleapis.com.evil.com/x",
    "https://user:pw@fcm.googleapis.com/x",
    "https://fcm.googleapis.com:8443/x",
    "https://localhost/x",
    "not a url",
  ])("refuses %s", (u) => expect(isAllowedPushEndpoint(u)).toBe(false));
});
