import { describe, expect, it } from "vitest";
import { formatReleaseTime, missionOutcome, missionView } from "@/lib/missions/detail";
import type { MissionCard } from "@/lib/missions/load";

const now = Date.parse("2026-12-01T20:00:00Z");
const past = "2026-12-01T19:00:00Z";
const future = "2026-12-01T21:00:00Z";

function card(over: Partial<MissionCard> = {}): MissionCard {
  return {
    assignmentId: 7,
    title: "m",
    description: null,
    points: 10,
    requiresPhoto: true,
    active: true,
    kind: "individual",
    status: "todo",
    releasedAt: null,
    expiresAt: null,
    durationMinutes: null,
    myPhotoPath: null,
    pointsAwarded: 0,
    ...over,
  };
}

describe("missionView", () => {
  it("is active for a todo or rejected mission still open", () => {
    expect(missionView(card(), now, false)).toBe("active");
    expect(missionView(card({ status: "rejected", expiresAt: future }), now, false)).toBe("active");
  });

  it("is pending while in review, also past the expiry", () => {
    expect(missionView(card({ status: "pending", expiresAt: past }), now, false)).toBe("pending");
  });

  it("is archive when approved, expired, switched off or the evening is closed", () => {
    expect(missionView(card({ status: "approved" }), now, false)).toBe("archive");
    expect(missionView(card({ expiresAt: past }), now, false)).toBe("archive");
    expect(missionView(card({ active: false }), now, false)).toBe("archive");
    expect(missionView(card(), now, true)).toBe("archive");
  });
});

describe("missionOutcome", () => {
  it("maps the archived states", () => {
    expect(missionOutcome(card({ status: "approved", active: false }), now)).toBe("completata");
    expect(missionOutcome(card({ active: false }), now)).toBe("non-disponibile");
    expect(missionOutcome(card({ status: "rejected", expiresAt: past }), now)).toBe("rifiutata");
    expect(missionOutcome(card({ expiresAt: past }), now)).toBe("scaduta");
    // Still open but the evening closed: no longer available.
    expect(missionOutcome(card(), now)).toBe("non-disponibile");
  });
});

describe("formatReleaseTime", () => {
  it("shows HH:MM in Italian time, or a dash", () => {
    expect(formatReleaseTime("2026-12-01T20:40:00Z")).toBe("21:40");
    expect(formatReleaseTime(null)).toBe("—");
  });
});
