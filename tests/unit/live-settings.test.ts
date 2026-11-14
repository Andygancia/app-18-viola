import { describe, expect, it } from "vitest";
import { isLeaderboardLocked, nextLiveSettings } from "@/lib/live-settings";

describe("isLeaderboardLocked", () => {
  it("is locked only when the leaderboard is not visible", () => {
    expect(isLeaderboardLocked({ leaderboard_visible: true })).toBe(false);
    expect(isLeaderboardLocked({ leaderboard_visible: false })).toBe(true);
    expect(isLeaderboardLocked(null)).toBe(true);
    expect(isLeaderboardLocked({})).toBe(true);
  });
});

describe("nextLiveSettings", () => {
  const current = { phase: "missions" as const, leaderboardVisible: false };

  it("returns null when nothing the guest shell shows has changed", () => {
    expect(nextLiveSettings(current, { phase: "missions", leaderboard_visible: false })).toBeNull();
    expect(nextLiveSettings(current, {})).toBeNull();
  });

  it("detects a phase change", () => {
    expect(nextLiveSettings(current, { phase: "finished", leaderboard_visible: false })).toEqual({
      phase: "finished",
      leaderboardVisible: false,
    });
  });

  it("detects the leaderboard being revealed or hidden", () => {
    expect(nextLiveSettings(current, { phase: "missions", leaderboard_visible: true })).toEqual({
      phase: "missions",
      leaderboardVisible: true,
    });
    expect(
      nextLiveSettings({ phase: "missions", leaderboardVisible: true }, { leaderboard_visible: false }),
    ).toEqual({ phase: "missions", leaderboardVisible: false });
  });
});
