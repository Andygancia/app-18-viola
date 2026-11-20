import { describe, expect, it } from "vitest";
import type { Rng } from "@/lib/missions/assign";
import { pickPointsMissions, planLevel, type PoolItem } from "@/lib/plan/points";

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

describe("planLevel", () => {
  it("base = round(perPlayer × average pool points)", () =>
    expect(planLevel({ poolPoints: [10, 20, 30], perPlayer: 3, mandatoryByGuest: [0, 0] })).toBe(60));
  it("rises to the highest mandatory total", () =>
    expect(planLevel({ poolPoints: [10, 20], perPlayer: 2, mandatoryByGuest: [0, 80] })).toBe(80));
  it("empty pool: level = max mandatory (0 if none)", () => {
    expect(planLevel({ poolPoints: [], perPlayer: 3, mandatoryByGuest: [40, 0] })).toBe(40);
    expect(planLevel({ poolPoints: [], perPlayer: 3, mandatoryByGuest: [] })).toBe(0);
  });
});

describe("pickPointsMissions", () => {
  const sum = (ids: number[], pool: PoolItem[]) =>
    ids.reduce((s, id) => s + pool.find((p) => p.id === id)!.points, 0);
  const none = () => new Map<number, number>();

  it("hits the target exactly when possible (10+20 beats 20 alone for 30)", () => {
    const pool = [{ id: 1, points: 20 }, { id: 2, points: 20 }, { id: 3, points: 10 }];
    const ids = pickPointsMissions({ pool, target: 30, perPlayer: 2, usage: none() }, mulberry32(1));
    expect(sum(ids, pool)).toBe(30);
  });
  it("falls back to the closest sum below, never above", () => {
    const pool = [{ id: 1, points: 20 }, { id: 2, points: 20 }];
    const ids = pickPointsMissions({ pool, target: 30, perPlayer: 2, usage: none() }, mulberry32(1));
    expect(sum(ids, pool)).toBe(20);
  });
  it("target 0 returns []", () => {
    const pool = [{ id: 1, points: 10 }];
    expect(pickPointsMissions({ pool, target: 0, perPlayer: 2, usage: none() }, mulberry32(1))).toEqual([]);
    expect(pickPointsMissions({ pool, target: -5, perPlayer: 2, usage: none() }, mulberry32(1))).toEqual([]);
  });
  it("prefers the combination whose count is closest to perPlayer", () => {
    const pool = [{ id: 1, points: 30 }, { id: 2, points: 10 }, { id: 3, points: 10 }, { id: 4, points: 10 }];
    const ids = pickPointsMissions({ pool, target: 30, perPlayer: 3, usage: none() }, mulberry32(1));
    expect([...ids].sort()).toEqual([2, 3, 4]);
  });
  it("among equal counts prefers less used missions", () => {
    const pool = [{ id: 1, points: 10 }, { id: 2, points: 10 }];
    const usage = new Map([[1, 5], [2, 0]]);
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(pickPointsMissions({ pool, target: 10, perPlayer: 1, usage }, mulberry32(seed))).toEqual([2]);
    }
    expect(usage).toEqual(new Map([[1, 5], [2, 0]]));
  });
  it("never repeats a mission", () => {
    const pool = [10, 10, 20, 20, 30].map((points, i) => ({ id: i + 1, points }));
    const ids = pickPointsMissions({ pool, target: 60, perPlayer: 3, usage: none() }, mulberry32(7));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("is deterministic for the same seed", () => {
    const pool = [10, 10, 10, 20, 20, 30].map((points, i) => ({ id: i + 1, points }));
    const run = () => pickPointsMissions({ pool, target: 40, perPlayer: 2, usage: none() }, mulberry32(42));
    expect(run()).toEqual(run());
  });
});
