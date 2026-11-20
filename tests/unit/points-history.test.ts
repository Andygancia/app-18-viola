import { describe, expect, it } from "vitest";
import { contestFlag, mergePointsHistory, type BonusHistoryRow, type MalusRowData } from "@/lib/points/history";

const m = (id: number, createdAt: string, over: Partial<MalusRowData> = {}): MalusRowData => ({
  id,
  target: "T",
  reporter: null,
  title: "x",
  points: 5,
  note: null,
  status: "active",
  createdAt,
  contestedAt: null,
  contestNote: null,
  penaltyTo: null,
  ...over,
});
const b = (id: number, createdAt: string): BonusHistoryRow => ({ id, name: "N", points: 10, kind: "bonus", createdAt });

describe("mergePointsHistory", () => {
  it("interleaves newest first", () => {
    const out = mergePointsHistory(
      [b(1, "2026-11-18T21:40:00Z"), b(2, "2026-11-18T22:10:00Z")],
      [m(1, "2026-11-18T21:50:00Z"), m(2, "2026-11-18T22:14:00Z")],
    );
    expect(out.map((i) => i.key)).toEqual(["m2", "b2", "m1", "b1"]);
  });
  it("handles empty inputs", () => {
    expect(mergePointsHistory([], [])).toEqual([]);
  });
  it("puts malus before bonus on a tie", () => {
    const t = "2026-11-18T22:00:00Z";
    expect(mergePointsHistory([b(1, t)], [m(1, t)]).map((i) => i.key)).toEqual(["m1", "b1"]);
  });
  it("puts higher id first for same-instant bonuses", () => {
    const t = "2026-11-18T22:00:00Z";
    expect(mergePointsHistory([b(1, t), b(2, t)], []).map((i) => i.key)).toEqual(["b2", "b1"]);
  });
  it("compares instants, not strings", () => {
    const out = mergePointsHistory([b(1, "2026-11-18T22:00:00+00:00")], [m(1, "2026-11-18T22:00:00.5Z")]);
    expect(out.map((i) => i.key)).toEqual(["m1", "b1"]);
  });
});

describe("contestFlag", () => {
  it("flags states", () => {
    expect(contestFlag(m(1, "x", { status: "contested" }))).toBe("pending");
    expect(contestFlag(m(1, "x", { status: "confirmed", contestedAt: "t" }))).toBe("decided");
    expect(contestFlag(m(1, "x", { status: "annulled", contestedAt: "t" }))).toBe("decided");
    expect(contestFlag(m(1, "x", { status: "active" }))).toBeNull();
    expect(contestFlag(m(1, "x", { status: "annulled" }))).toBeNull();
  });
});
