import { describe, expect, it } from "vitest";
import type { LeaderboardRow } from "@/lib/leaderboard";
import { podiumSlots } from "@/lib/vv/podium";

function row(n: number): LeaderboardRow {
  return {
    user_id: `u${n}`,
    display_name: `Ospite ${n}`,
    nickname: null,
    avatar_path: null,
    points: 100 - n,
    completed: 0,
  };
}

const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i + 1));

describe("podiumSlots", () => {
  it("is empty with no players", () => {
    expect(podiumSlots([])).toEqual({ left: null, center: null, right: null, rest: [] });
  });

  it("puts a single player in the centre", () => {
    const s = podiumSlots(rows(1));
    expect(s.center?.user_id).toBe("u1");
    expect(s.left).toBeNull();
    expect(s.right).toBeNull();
    expect(s.rest).toEqual([]);
  });

  it("puts the 2nd on the left with two players", () => {
    const s = podiumSlots(rows(2));
    expect(s.center?.user_id).toBe("u1");
    expect(s.left?.user_id).toBe("u2");
    expect(s.right).toBeNull();
    expect(s.rest).toEqual([]);
  });

  it("puts 2nd left, 1st centre, 3rd right with three players", () => {
    const s = podiumSlots(rows(3));
    expect([s.left?.user_id, s.center?.user_id, s.right?.user_id]).toEqual(["u2", "u1", "u3"]);
    expect(s.rest).toEqual([]);
  });

  it("keeps position 4 onwards in the list order", () => {
    const s = podiumSlots(rows(5));
    expect([s.left?.user_id, s.center?.user_id, s.right?.user_id]).toEqual(["u2", "u1", "u3"]);
    expect(s.rest.map((r) => r.user_id)).toEqual(["u4", "u5"]);
  });

  it("follows the list order on ties (no shared places)", () => {
    const tied = rows(4).map((r) => ({ ...r, points: 50 }));
    const s = podiumSlots(tied);
    expect([s.left?.user_id, s.center?.user_id, s.right?.user_id]).toEqual(["u2", "u1", "u3"]);
    expect(s.rest.map((r) => r.user_id)).toEqual(["u4"]);
  });
});
