import { describe, expect, it } from "vitest";
import {
  buildGroups,
  pickIndividualMissions,
  pickSmallestGroup,
  type Rng,
} from "@/lib/missions/assign";

function mulberry32(seed: number): Rng {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ids = (n: number, prefix = "p") => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("pickIndividualMissions", () => {
  it("each player gets perPlayer distinct missions", () => {
    const pool = range(10);
    const res = pickIndividualMissions(pool, ids(7), 3, mulberry32(1));
    expect(res.size).toBe(7);
    for (const list of res.values()) {
      expect(list).toHaveLength(3);
      expect(new Set(list).size).toBe(3);
      for (const id of list) expect(pool).toContain(id);
    }
  });

  it("usage is balanced", () => {
    const res = pickIndividualMissions(range(6), ids(8), 3, mulberry32(2));
    const usage = new Map<number, number>(range(6).map((m) => [m, 0]));
    for (const list of res.values()) for (const m of list) usage.set(m, usage.get(m)! + 1);
    const counts = [...usage.values()];
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });

  it("small pool gives whole pool", () => {
    const res = pickIndividualMissions([1, 2], ids(4), 3, mulberry32(3));
    for (const list of res.values()) expect([...list].sort()).toEqual([1, 2]);
  });

  it("empty pool gives empty lists", () => {
    const res = pickIndividualMissions([], ids(3), 3, mulberry32(4));
    expect(res.size).toBe(3);
    for (const list of res.values()) expect(list).toEqual([]);
  });

  it("does not mutate existingUsage", () => {
    const usage = new Map([[1, 5]]);
    pickIndividualMissions([1, 2, 3], ids(3), 2, mulberry32(5), usage);
    expect([...usage.entries()]).toEqual([[1, 5]]);
  });

  it("prefers missions with lower existing usage", () => {
    const usage = new Map([[1, 10], [2, 10]]);
    const res = pickIndividualMissions([1, 2, 3], ["a"], 1, mulberry32(6), usage);
    expect(res.get("a")).toEqual([3]);
  });
});

describe("pickIndividualMissions with isEligible", () => {
  it("isEligible filters per player", () => {
    const eligible = (m: number, p: string) => !(p === "b" && m === 1);
    for (let seed = 1; seed <= 20; seed++) {
      const res = pickIndividualMissions([1, 2, 3], ["a", "b"], 2, mulberry32(seed), undefined, eligible);
      expect(res.get("b")).toHaveLength(2);
      expect(res.get("b")).not.toContain(1);
      expect(res.get("a")).toHaveLength(2);
    }
  });

  it("player eligible for fewer missions than perPlayer gets fewer", () => {
    const eligible = (m: number, p: string) => p !== "b" || m === 3;
    const res = pickIndividualMissions([1, 2, 3], ["a", "b"], 2, mulberry32(7), undefined, eligible);
    expect(res.get("b")).toEqual([3]);
    expect(res.get("a")).toHaveLength(2);
  });
});

describe("buildGroups", () => {
  it("groups sizes differ by at most one", () => {
    for (const n of [1, 2, 5, 9, 13, 30]) {
      const players = ids(n);
      const groups = buildGroups(players, 4, mulberry32(n));
      expect(groups.flat().sort()).toEqual([...players].sort());
      const sizes = groups.map((g) => g.length);
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    }
  });

  it("no players gives no groups", () => {
    expect(buildGroups([], 4, mulberry32(1))).toEqual([]);
  });
});

describe("pickSmallestGroup", () => {
  it("returns smallest", () => {
    const rng = mulberry32(1);
    expect(
      pickSmallestGroup(
        [{ groupId: 1, size: 4 }, { groupId: 2, size: 3 }, { groupId: 3, size: 4 }],
        rng,
      ),
    ).toBe(2);
    expect(pickSmallestGroup([], rng)).toBeNull();
  });
});
