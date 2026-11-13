import { describe, expect, it } from "vitest";
import { isMissed, isNewMission, sortByUrgency } from "@/lib/missions/timing";

const now = Date.parse("2026-12-01T20:00:00Z");
const c = (id: number, status: "todo" | "pending" | "approved" | "rejected", expiresAt: string | null, releasedAt: string | null = null) => ({
  id, status, expiresAt, releasedAt,
});

describe("timing", () => {
  it("missed only when expired without valid submission", () => {
    expect(isMissed(c(1, "todo", "2026-12-01T19:59:00Z"), now)).toBe(true);
    expect(isMissed(c(1, "rejected", "2026-12-01T19:59:00Z"), now)).toBe(true);
    expect(isMissed(c(1, "pending", "2026-12-01T19:59:00Z"), now)).toBe(false);
    expect(isMissed(c(1, "approved", "2026-12-01T19:59:00Z"), now)).toBe(false);
    expect(isMissed(c(1, "todo", "2026-12-01T20:01:00Z"), now)).toBe(false);
    expect(isMissed(c(1, "todo", null), now)).toBe(false);
  });
  it("new within 10 minutes", () => {
    expect(isNewMission(c(1, "todo", null, "2026-12-01T19:51:00Z"), now)).toBe(true);
    expect(isNewMission(c(1, "todo", null, "2026-12-01T19:49:00Z"), now)).toBe(false);
  });
  it("soonest expiry first, rest keep order", () => {
    const list = [
      c(1, "todo", null),
      c(2, "todo", "2026-12-01T20:30:00Z"),
      c(3, "todo", "2026-12-01T20:10:00Z"),
      c(4, "approved", "2026-12-01T20:05:00Z"),
      c(5, "todo", "2026-12-01T19:00:00Z"),
    ];
    expect(sortByUrgency(list, now).map((m) => m.id)).toEqual([3, 2, 1, 4, 5]);
  });
});
