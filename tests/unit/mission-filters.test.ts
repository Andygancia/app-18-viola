import { describe, expect, it } from "vitest";
import type { MissionCard } from "@/lib/missions/load";
import { filterCounts, filterMissions, missionNumber, parseFilter } from "@/lib/missions/filters";

const now = Date.parse("2026-12-01T20:00:00Z");
const past = "2026-12-01T19:00:00Z";
const future = "2026-12-01T21:00:00Z";

function card(id: number, over: Partial<MissionCard> = {}): MissionCard {
  return {
    assignmentId: id,
    title: `m${id}`,
    description: null,
    points: 10,
    requiresPhoto: false,
    requiresText: false,
    difficulty: 1,
    active: true,
    vote: false,
    kind: "individual",
    status: "todo",
    releasedAt: null,
    expiresAt: null,
    durationMinutes: null,
    myPhotoPath: null,
    pointsAwarded: 0,
    duel: null,
    ...over,
  };
}

describe("parseFilter", () => {
  it("accepts the three filters", () => {
    expect(parseFilter("attive")).toBe("attive");
    expect(parseFilter("revisione")).toBe("revisione");
    expect(parseFilter("archivio")).toBe("archivio");
  });
  it("defaults to attive", () => {
    expect(parseFilter(undefined)).toBe("attive");
    expect(parseFilter("boh")).toBe("attive");
    expect(parseFilter("")).toBe("attive");
  });
});

describe("filterMissions", () => {
  const cards = [
    card(1),
    card(2, { status: "rejected", expiresAt: future }),
    card(3, { status: "pending" }),
    card(4, { status: "approved" }),
    card(5, { expiresAt: past }),
    card(6, { active: false }),
    card(7, { status: "rejected", expiresAt: past }),
  ];
  const ids = (f: "attive" | "revisione" | "archivio") =>
    filterMissions(cards, f, now, false).map((m) => m.assignmentId);

  it("attive: todo or rejected, active, not expired (rejected-but-active included)", () => {
    expect(ids("attive").sort()).toEqual([1, 2]);
  });
  it("revisione: pending only", () => {
    expect(ids("revisione")).toEqual([3]);
  });
  it("archivio: approved, missed, inactive, rejected-and-expired", () => {
    expect(ids("archivio").sort()).toEqual([4, 5, 6, 7]);
  });
  it("archivio is sorted newest first by releasedAt, falling back to assignment id", () => {
    const list = [
      card(1, { status: "approved", releasedAt: "2026-12-01T18:00:00Z" }),
      card(2, { status: "approved", releasedAt: "2026-12-01T19:30:00Z" }),
      card(9, { status: "approved" }),
      card(8, { status: "approved" }),
    ];
    const out = filterMissions(list, "archivio", now, false).map((m) => m.assignmentId);
    expect(out).toEqual([2, 1, 9, 8]);
  });
  it("closed evening: attive is empty and everything not pending is archived", () => {
    const closedIds = (f: "attive" | "revisione" | "archivio") =>
      filterMissions(cards, f, now, true).map((m) => m.assignmentId);
    expect(closedIds("attive")).toEqual([]);
    expect(closedIds("revisione")).toEqual([3]);
    expect(closedIds("archivio").sort()).toEqual([1, 2, 4, 5, 6, 7]);
  });
  it("does not mutate the input", () => {
    const copy = [...cards];
    filterMissions(cards, "archivio", now, false);
    expect(cards).toEqual(copy);
  });
});

describe("filterCounts", () => {
  it("counts each bucket", () => {
    const cards = [
      card(1),
      card(2, { status: "pending" }),
      card(3, { status: "approved" }),
      card(4, { expiresAt: past }),
    ];
    expect(filterCounts(cards, now, false)).toEqual({ attive: 1, revisione: 1, archivio: 2 });
  });
  it("closed evening: no active count, the doable ones move to archivio", () => {
    const cards = [
      card(1),
      card(2, { status: "pending" }),
      card(3, { status: "approved" }),
      card(4, { expiresAt: past }),
    ];
    expect(filterCounts(cards, now, true)).toEqual({ attive: 0, revisione: 1, archivio: 3 });
  });
  it("is all zeros when empty", () => {
    expect(filterCounts([], now, false)).toEqual({ attive: 0, revisione: 0, archivio: 0 });
  });
});

describe("missionNumber", () => {
  it("pads to three digits", () => {
    expect(missionNumber(7)).toBe("#007");
    expect(missionNumber(42)).toBe("#042");
    expect(missionNumber(1234)).toBe("#1234");
  });
});

describe("voting missions", () => {
  const voting = card(1, { status: "voting", vote: true, expiresAt: past });
  const rejectedVote = card(2, { status: "rejected", vote: true });
  it("a voting card is in REVISIONE, not ATTIVE or ARCHIVIO", () => {
    const cards = [voting, rejectedVote];
    expect(filterMissions(cards, "revisione", now, false).map((m) => m.assignmentId)).toEqual([1]);
    expect(filterMissions(cards, "attive", now, false)).toEqual([]);
    expect(filterMissions(cards, "archivio", now, false).map((m) => m.assignmentId)).toEqual([2]);
  });
});
