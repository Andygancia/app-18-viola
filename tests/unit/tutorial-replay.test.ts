import { describe, expect, it } from "vitest";
import { replayTarget } from "@/lib/tutorial/replay";

const done = "2026-11-19T20:00:00Z";

describe("replayTarget", () => {
  it("a missing profile goes to the login", () => {
    expect(replayTarget(null)).toEqual({ redirect: "/login" });
  });
  it("a host previews the guest path and goes back to Info", () => {
    expect(replayTarget({ is_host: true, role: "guest", tutorial_done_at: null })).toEqual({
      path: "guest",
      exitHref: "/host/info",
    });
  });
  it("an access user replays the staff path and goes back to the QR", () => {
    expect(replayTarget({ is_host: false, role: "access", tutorial_done_at: done })).toEqual({
      path: "access",
      exitHref: "/accesso",
    });
  });
  it("a guest who finished it replays the guest path and goes back home", () => {
    expect(replayTarget({ is_host: false, role: "guest", tutorial_done_at: done })).toEqual({
      path: "guest",
      exitHref: "/home",
    });
  });
  it("a guest who has not finished it is sent to the first-access gate", () => {
    expect(replayTarget({ is_host: false, role: "guest", tutorial_done_at: null })).toEqual({ redirect: "/home" });
  });
});
