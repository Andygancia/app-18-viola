import { describe, expect, it } from "vitest";
import { enqueueBonus, parseBonusPoints, type BonusItem } from "@/lib/vv/bonus-queue";

describe("parseBonusPoints", () => {
  it("parses the points", () => {
    expect(parseBonusPoints("+15 punti")).toBe(15);
    expect(parseBonusPoints("+1000 punti")).toBe(1000);
  });
  it("returns null otherwise", () => {
    expect(parseBonusPoints("ciao")).toBeNull();
  });
});

describe("enqueueBonus", () => {
  const a: BonusItem = { id: 1, points: 5 };
  const b: BonusItem = { id: 2, points: 10 };
  const c: BonusItem = { id: 3, points: 15 };
  it("appends a new item", () => {
    expect(enqueueBonus([], a, new Set())).toEqual([a]);
  });
  it("ignores a duplicate id still queued", () => {
    expect(enqueueBonus([a], { id: 1, points: 99 }, new Set())).toEqual([a]);
  });
  it("ignores an id already seen", () => {
    expect(enqueueBonus([], a, new Set([1]))).toEqual([]);
  });
  it("keeps arrival order", () => {
    let q: BonusItem[] = [];
    const seen = new Set<number>();
    q = enqueueBonus(q, a, seen);
    q = enqueueBonus(q, b, seen);
    q = enqueueBonus(q, c, seen);
    expect(q.map((x) => x.id)).toEqual([1, 2, 3]);
  });
});
