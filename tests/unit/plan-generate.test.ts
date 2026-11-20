import { describe, expect, it } from "vitest";
import type { Rng } from "@/lib/missions/assign";
import {
  generatePlan,
  mandatoryPointsByGuest,
  pickDuelPair,
  planTimesForLateGuest,
  type PlanInput,
  type PlanOutput,
} from "@/lib/plan/generate";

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

type Mission = PlanInput["missions"][number];

let nextId = 1;
function mission(over: Partial<Mission> = {}): Mission {
  return {
    id: nextId++,
    kind: "individual",
    recipients: "normal",
    randomCount: null,
    audience: "all",
    audienceUsers: [],
    targetUserId: null,
    suggestedAt: null,
    points: 10,
    ...over,
  };
}

const guests = (n: number) => Array.from({ length: n }, (_, i) => `g${i}`);
const START = "2026-11-21T21:00:00.000Z";
const END = "2026-11-22T00:00:00.000Z"; // 180 minutes
const MIN = 60_000;

function input(over: Partial<PlanInput>): PlanInput {
  return {
    guests: [],
    missions: [],
    individualPerPlayer: 3,
    groupSize: 4,
    windowStart: START,
    windowEnd: END,
    ...over,
  };
}

const ms = (iso: string) => new Date(iso).getTime();

/** Recipient keys of a row: the user, or the team(s). */
function keyOf(r: PlanOutput["rows"][number]): string | null {
  if (r.target === "user") return `u:${r.userId}`;
  if (r.target === "group") return `t:${r.teamIndex}`;
  return null;
}

describe("generatePlan: individual missions", () => {
  it("every guest gets individualPerPlayer distinct rows and except is honoured", () => {
    const pool = Array.from({ length: 8 }, () => mission());
    const except = mission({ audience: "except", audienceUsers: ["g0"] });
    const only = mission({ audience: "only", audienceUsers: ["g1", "g2", "ghost"] });
    const poolIds = new Set([...pool, except].map((m) => m.id));
    for (let seed = 1; seed <= 10; seed++) {
      const out = generatePlan(
        input({ guests: guests(6), missions: [...pool, except, only] }),
        mulberry32(seed),
      );
      for (const g of guests(6)) {
        const mine = out.rows.filter(
          (r) => r.target === "user" && r.userId === g && poolIds.has(r.missionId),
        );
        // The "only" mission (10 points) counts toward g1/g2's share of the level (30).
        const expected = g === "g1" || g === "g2" ? 2 : 3;
        expect(mine).toHaveLength(expected);
        expect(new Set(mine.map((r) => r.missionId)).size).toBe(expected);
      }
      expect(
        out.rows.some((r) => r.missionId === except.id && r.userId === "g0"),
      ).toBe(false);
    }
  });

  it("gives fewer rows when the pool is short", () => {
    const pool = [mission(), mission()];
    const out = generatePlan(
      input({ guests: guests(3), missions: pool, individualPerPlayer: 5 }),
      mulberry32(1),
    );
    for (const g of guests(3)) {
      expect(out.rows.filter((r) => r.userId === g)).toHaveLength(2);
    }
  });

  it("an 'only' mission goes to each listed guest in the list", () => {
    const only = mission({ audience: "only", audienceUsers: ["g1", "g2", "ghost"] });
    const out = generatePlan(
      input({ guests: guests(4), missions: [only, mission(), mission(), mission()] }),
      mulberry32(2),
    );
    const rows = out.rows.filter((r) => r.missionId === only.id);
    expect(rows.every((r) => r.target === "user")).toBe(true);
    expect(rows.map((r) => r.userId).sort()).toEqual(["g1", "g2"]);
  });

  it("individual 'all' and 'random' give a single row each", () => {
    const all = mission({ recipients: "all" });
    const rnd = mission({ recipients: "random", randomCount: 3 });
    const out = generatePlan(input({ guests: guests(5), missions: [all, rnd] }), mulberry32(3));
    const allRows = out.rows.filter((r) => r.missionId === all.id);
    const rndRows = out.rows.filter((r) => r.missionId === rnd.id);
    expect(allRows).toHaveLength(1);
    expect(allRows[0].target).toBe("all");
    expect(allRows[0].userId).toBeUndefined();
    expect(rndRows).toHaveLength(1);
    expect(rndRows[0].target).toBe("random");
    expect(rndRows[0].randomCount).toBe(3);
  });
});

describe("generatePlan: specific missions", () => {
  it("gives one user row for the target, ignoring legacy recipients", () => {
    const spec = mission({ kind: "specific", targetUserId: "g3", recipients: "all" });
    const out = generatePlan(input({ guests: guests(5), missions: [spec] }), mulberry32(4));
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0]).toMatchObject({ missionId: spec.id, target: "user", userId: "g3" });
  });
});

describe("generatePlan: group missions", () => {
  it("one row per team per normal group mission, at distinct times per team", () => {
    const gm = [mission({ kind: "group" }), mission({ kind: "group" }), mission({ kind: "group" })];
    const out = generatePlan(input({ guests: guests(8), missions: gm }), mulberry32(5));
    expect(out.teams).toHaveLength(2);
    expect(out.teams.flat().sort()).toEqual(guests(8).sort());
    expect(out.rows).toHaveLength(6);
    for (let t = 0; t < out.teams.length; t++) {
      const mine = out.rows.filter((r) => r.target === "group" && r.teamIndex === t);
      expect(mine.map((r) => r.missionId).sort()).toEqual(gm.map((m) => m.id).sort());
      expect(new Set(mine.map((r) => r.plannedAt)).size).toBe(3);
    }
  });

  it("skips teams excluded by the audience", () => {
    const gm = mission({ kind: "group", audience: "except", audienceUsers: ["g0"] });
    const out = generatePlan(input({ guests: guests(8), missions: [gm] }), mulberry32(6));
    const excludedTeam = out.teams.findIndex((t) => t.includes("g0"));
    const rows = out.rows.filter((r) => r.missionId === gm.id);
    expect(rows).toHaveLength(out.teams.length - 1);
    expect(rows.some((r) => r.teamIndex === excludedTeam)).toBe(false);
  });

  it("group 'all' gives one row per team at an identical time", () => {
    const gm = mission({ kind: "group", recipients: "all" });
    const out = generatePlan(
      input({ guests: guests(12), missions: [gm, mission({ kind: "group" })] }),
      mulberry32(7),
    );
    const rows = out.rows.filter((r) => r.missionId === gm.id);
    expect(out.teams).toHaveLength(3);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.target === "group")).toBe(true);
    expect(new Set(rows.map((r) => r.teamIndex)).size).toBe(3);
    expect(new Set(rows.map((r) => r.plannedAt)).size).toBe(1);
  });

  it("group 'random' N gives N distinct team rows at an identical time", () => {
    const gm = mission({ kind: "group", recipients: "random", randomCount: 2 });
    const out = generatePlan(input({ guests: guests(12), missions: [gm] }), mulberry32(8));
    const rows = out.rows.filter((r) => r.missionId === gm.id);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.target === "group")).toBe(true);
    expect(new Set(rows.map((r) => r.teamIndex)).size).toBe(2);
    expect(new Set(rows.map((r) => r.plannedAt)).size).toBe(1);
  });

  it("reuses existing teams and puts new guests in the smallest one", () => {
    const out = generatePlan(
      input({
        guests: guests(6),
        missions: [mission({ kind: "group" })],
        existingTeams: [["g0", "g1", "g2"], ["g3", "g4"], ["gone"]],
      }),
      mulberry32(9),
    );
    expect(out.teams).toEqual([["g0", "g1", "g2"], ["g3", "g4", "g5"]]);
    expect(out.rows).toHaveLength(2);
  });
});

describe("generatePlan: times", () => {
  const rich = () =>
    input({
      guests: guests(10),
      missions: [
        ...Array.from({ length: 6 }, () => mission()),
        mission({ kind: "specific", targetUserId: "g4" }),
        mission({ kind: "group" }),
        mission({ kind: "group" }),
        mission({ kind: "group" }),
        mission({ kind: "group", recipients: "all" }),
        mission({ recipients: "random", randomCount: 2 }),
      ],
    });

  it("all times lie inside the window and are whole minutes", () => {
    const out = generatePlan(
      { ...rich(), windowStart: "2026-11-21T21:00:30.500Z", windowEnd: "2026-11-21T23:59:10.000Z" },
      mulberry32(10),
    );
    expect(out.rows.length).toBeGreaterThan(30);
    for (const r of out.rows) {
      const t = ms(r.plannedAt);
      expect(t % MIN).toBe(0);
      expect(t).toBeGreaterThanOrEqual(ms("2026-11-21T21:00:30.500Z"));
      expect(t).toBeLessThanOrEqual(ms("2026-11-21T23:59:10.000Z"));
    }
  });

  it("uses suggestedAt when inside the window, ignores it outside", () => {
    const inside = mission({ recipients: "all", suggestedAt: "2026-11-21T22:17:00+00:00" });
    const outside = mission({ recipients: "all", suggestedAt: "2026-11-20T22:17:00+00:00" });
    const out = generatePlan(
      input({ guests: guests(3), missions: [inside, outside, mission(), mission()] }),
      mulberry32(11),
    );
    const a = out.rows.find((r) => r.missionId === inside.id)!;
    const b = out.rows.find((r) => r.missionId === outside.id)!;
    expect(a.plannedAt).toBe("2026-11-21T22:17:00.000Z");
    expect(ms(b.plannedAt)).toBeGreaterThanOrEqual(ms(START));
    expect(ms(b.plannedAt)).toBeLessThanOrEqual(ms(END));
  });

  it("gives each team a different time for the same normal group mission", () => {
    for (const [nGuests, end] of [
      [30, END],
      [20, END],
      [12, "2026-11-21T23:00:00.000Z"],
      [40, "2026-11-21T22:00:00.000Z"], // more rows than minutes
    ] as const) {
      const gm = Array.from({ length: 6 }, () => mission({ kind: "group" }));
      const plan = input({
        guests: guests(nGuests),
        missions: [...Array.from({ length: 10 }, () => mission()), ...gm],
        groupSize: 4,
        windowEnd: end,
      });
      for (let seed = 1; seed <= 200; seed++) {
        const out = generatePlan(plan, mulberry32(seed));
        for (const m of gm) {
          const times = out.rows.filter((r) => r.missionId === m.id).map((r) => r.plannedAt);
          expect(times.length).toBe(out.teams.length);
          expect(new Set(times).size).toBe(times.length);
        }
      }
    }
  });

  it("spaces an individual 'all' row from the per-guest rows of the guests it reaches", () => {
    const windowMin = 180;
    for (let seed = 1; seed <= 30; seed++) {
      const all = mission({ recipients: "all", audience: "except", audienceUsers: ["g5", "g6", "g7"] });
      const plan = input({
        guests: guests(8),
        missions: [all, ...Array.from({ length: 6 }, () => mission())],
      });
      const out = generatePlan(plan, mulberry32(seed));
      const allAt = ms(out.rows.find((r) => r.missionId === all.id)!.plannedAt) / MIN;
      for (const g of guests(5)) {
        const mine = out.rows.filter((r) => r.userId === g).map((r) => ms(r.plannedAt) / MIN);
        const gap = Math.max(5, Math.floor(windowMin / (mine.length + 2) / 2));
        for (const t of mine) expect(Math.abs(t - allAt)).toBeGreaterThanOrEqual(gap);
      }
    }
  });

  it("keeps the per-recipient minimum gap for a feasible input", () => {
    const windowMin = 180;
    for (let seed = 1; seed <= 15; seed++) {
      const out = generatePlan(rich(), mulberry32(seed));
      const byKey = new Map<string, number[]>();
      for (const r of out.rows) {
        const k = keyOf(r);
        if (!k) continue;
        byKey.set(k, [...(byKey.get(k) ?? []), ms(r.plannedAt) / MIN]);
      }
      for (const times of byKey.values()) {
        const gap = Math.max(5, Math.floor(windowMin / (times.length + 1) / 2));
        times.sort((x, y) => x - y);
        for (let i = 1; i < times.length; i++) {
          expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(gap);
        }
      }
    }
  });

  it("has no long gaps: largest gap ≤ 2 × window / rows", () => {
    for (let seed = 1; seed <= 15; seed++) {
      const out = generatePlan(
        input({
          guests: guests(8),
          missions: [
            ...Array.from({ length: 5 }, () => mission()),
            mission({ kind: "group" }),
            mission({ kind: "group" }),
          ],
          individualPerPlayer: 2,
        }),
        mulberry32(seed),
      );
      expect(out.rows.length).toBeGreaterThanOrEqual(10);
      const times = out.rows.map((r) => ms(r.plannedAt) / MIN).sort((x, y) => x - y);
      let largest = 0;
      for (let i = 1; i < times.length; i++) largest = Math.max(largest, times[i] - times[i - 1]);
      expect(largest).toBeLessThanOrEqual((2 * 180) / out.rows.length);
    }
  });

  it("is deterministic for the same seed", () => {
    const plan = rich();
    expect(generatePlan(plan, mulberry32(42))).toEqual(generatePlan(plan, mulberry32(42)));
    expect(generatePlan(plan, mulberry32(42))).not.toEqual(generatePlan(plan, mulberry32(43)));
  });

  it("returns an empty plan for no guests and no missions", () => {
    expect(generatePlan(input({}), mulberry32(1))).toEqual({ teams: [], rows: [], level: 0 });
  });
});

describe("planTimesForLateGuest", () => {
  it("places times in the remaining window, whole minutes, spread apart", () => {
    const now = "2026-11-21T22:30:20.000Z";
    for (let seed = 1; seed <= 10; seed++) {
      const times = planTimesForLateGuest(
        { individualMissionIds: [1, 2, 3], windowStart: START, windowEnd: END, now },
        mulberry32(seed),
      );
      expect(times).toHaveLength(3);
      const mins = times.map((t) => ms(t) / MIN).sort((x, y) => x - y);
      for (const t of times) {
        expect(ms(t) % MIN).toBe(0);
        expect(ms(t)).toBeGreaterThanOrEqual(ms(now));
        expect(ms(t)).toBeLessThanOrEqual(ms(END));
      }
      // remaining 89 min, 3 rows → gap max(5, floor(89/4/2)) = 11
      for (let i = 1; i < mins.length; i++) expect(mins[i] - mins[i - 1]).toBeGreaterThanOrEqual(11);
    }
  });

  it("uses the whole window when the evening has not started", () => {
    const times = planTimesForLateGuest(
      { individualMissionIds: [1, 2], windowStart: START, windowEnd: END, now: "2026-11-21T18:00:00Z" },
      mulberry32(1),
    );
    for (const t of times) {
      expect(ms(t)).toBeGreaterThanOrEqual(ms(START));
      expect(ms(t)).toBeLessThanOrEqual(ms(END));
    }
  });

  it("uses the next 30 minutes once the window has ended", () => {
    const now = "2026-11-22T00:40:10.000Z";
    const times = planTimesForLateGuest(
      { individualMissionIds: [1, 2, 3], windowStart: START, windowEnd: END, now },
      mulberry32(2),
    );
    expect(times).toHaveLength(3);
    for (const t of times) {
      expect(ms(t) % MIN).toBe(0);
      expect(ms(t)).toBeGreaterThanOrEqual(ms(now));
      expect(ms(t)).toBeLessThanOrEqual(ms(now) + 30 * MIN);
    }
  });

  it("returns nothing for no missions", () => {
    expect(
      planTimesForLateGuest(
        { individualMissionIds: [], windowStart: START, windowEnd: END, now: START },
        mulberry32(1),
      ),
    ).toEqual([]);
  });
});

describe("duel missions", () => {
  const duel = (over: Partial<Mission> = {}) => mission({ kind: "duel", ...over });
  const duelRows = (out: PlanOutput) => out.rows.filter((r) => r.target === "duel");
  const pairKey = (r: { userId?: string; userId2?: string }) =>
    [r.userId, r.userId2].sort().join("|");

  it("a normal duel mission yields one row with two distinct allowed guests", () => {
    const g = guests(5);
    const out = generatePlan(input({ guests: g, missions: [duel()] }), mulberry32(1));
    const rows = duelRows(out);
    expect(rows).toHaveLength(1);
    expect(rows[0].userId).not.toBe(rows[0].userId2);
    expect(g).toContain(rows[0].userId);
    expect(g).toContain(rows[0].userId2);
  });

  it("duel pairs do not repeat when guests allow", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const missions = [duel(), duel(), duel()];
      const out = generatePlan(input({ guests: guests(4), missions }), mulberry32(seed));
      expect(new Set(duelRows(out).map(pairKey)).size).toBe(3);
    }
  });

  it("duel respects only and except audiences", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const only = duel({ audience: "only", audienceUsers: ["g1", "g2", "outsider"] });
      const except = duel({ audience: "except", audienceUsers: ["g1"] });
      const out = generatePlan(
        input({ guests: guests(4), missions: [only, except] }),
        mulberry32(seed),
      );
      const o = duelRows(out).find((r) => r.missionId === only.id)!;
      expect(new Set([o.userId, o.userId2])).toEqual(new Set(["g1", "g2"]));
      const e = duelRows(out).find((r) => r.missionId === except.id)!;
      expect([e.userId, e.userId2]).not.toContain("g1");
    }
    const lone = duel({ audience: "only", audienceUsers: ["g1", "outsider"] });
    const out = generatePlan(input({ guests: guests(4), missions: [lone] }), mulberry32(1));
    expect(duelRows(out)).toHaveLength(0);
  });

  it("random and all duel missions yield one row without users", () => {
    const r = duel({ recipients: "random", randomCount: 2 });
    const a = duel({ recipients: "all" });
    const out = generatePlan(input({ guests: guests(4), missions: [r, a] }), mulberry32(1));
    const rr = out.rows.filter((x) => x.missionId === r.id);
    const ar = out.rows.filter((x) => x.missionId === a.id);
    expect(rr).toHaveLength(1);
    expect(rr[0]).toMatchObject({ target: "random", randomCount: 2 });
    expect(ar).toHaveLength(1);
    expect(ar[0]).toMatchObject({ target: "all" });
    expect(ar[0].userId).toBeUndefined();
  });

  it("duels do not change the individual quota", () => {
    const g = guests(4);
    const missions = [mission(), mission(), mission(), duel()];
    const out = generatePlan(
      input({ guests: g, missions, individualPerPlayer: 1 }),
      mulberry32(3),
    );
    for (const id of g) {
      expect(out.rows.filter((r) => r.target === "user" && r.userId === id)).toHaveLength(1);
    }
    expect(duelRows(out)).toHaveLength(1);
  });

  it("pickDuelPair returns null with fewer than two candidates", () => {
    expect(pickDuelPair([], new Set(), new Map(), mulberry32(1))).toBeNull();
    expect(pickDuelPair(["a"], new Set(), new Map(), mulberry32(1))).toBeNull();
    const p = pickDuelPair(["a", "b"], new Set(), new Map(), mulberry32(1))!;
    expect([...p].sort()).toEqual(["a", "b"]);
  });
});

describe("generatePlan: equal achievable points", () => {
  const userSum = (out: PlanOutput, g: string) =>
    out.rows
      .filter((r) => r.target === "user" && r.userId === g)
      .reduce((s, r) => s + (r.points ?? 0), 0);

  it("gives every guest the same achievable points", () => {
    const pool = [10, 20, 30, 10, 30].map((points) => mission({ points }));
    for (let seed = 1; seed <= 10; seed++) {
      const out = generatePlan(
        input({ guests: guests(4), missions: pool, individualPerPlayer: 2 }),
        mulberry32(seed),
      );
      expect(out.level).toBe(40);
      for (const g of guests(4)) expect(userSum(out, g)).toBe(40);
    }
  });

  it("a guest with specific missions gets fewer pool missions", () => {
    const pool = [10, 10, 20, 20].map((points) => mission({ points }));
    const spec = mission({ kind: "specific", targetUserId: "g0", points: 40 });
    const poolIds = new Set(pool.map((m) => m.id));
    for (let seed = 1; seed <= 10; seed++) {
      const out = generatePlan(
        input({ guests: guests(3), missions: [...pool, spec], individualPerPlayer: 3 }),
        mulberry32(seed),
      );
      expect(out.level).toBe(45);
      const poolRows = (g: string) =>
        out.rows.filter((r) => r.userId === g && poolIds.has(r.missionId));
      expect(out.rows.some((r) => r.missionId === spec.id && r.userId === "g0")).toBe(true);
      expect(poolRows("g0").length).toBeLessThan(poolRows("g1").length);
    }
  });

  it("specific missions always appear, even above the level", () => {
    const pool = [mission({ points: 10 })];
    const spec = mission({ kind: "specific", targetUserId: "g0", points: 100 });
    const out = generatePlan(
      input({ guests: guests(2), missions: [...pool, spec], individualPerPlayer: 1 }),
      mulberry32(3),
    );
    expect(out.level).toBe(100);
    expect(out.rows.some((r) => r.missionId === spec.id && r.userId === "g0")).toBe(true);
    expect(userSum(out, "g1")).toBeLessThanOrEqual(100);
  });

  it("user rows carry the mission points", () => {
    const pool = [mission({ points: 15 }), mission({ points: 25 })];
    const only = mission({ audience: "only", audienceUsers: ["g1"], points: 7 });
    const spec = mission({ kind: "specific", targetUserId: "g0", points: 9 });
    const byId = new Map([...pool, only, spec].map((m) => [m.id, m.points]));
    const out = generatePlan(
      input({ guests: guests(2), missions: [...pool, only, spec], individualPerPlayer: 1 }),
      mulberry32(4),
    );
    const userRows = out.rows.filter((r) => r.target === "user");
    expect(userRows.length).toBeGreaterThan(0);
    for (const r of userRows) expect(r.points).toBe(byId.get(r.missionId));
  });
});

describe("mandatoryPointsByGuest", () => {
  it("sums specific and 'only' individual points per guest, 0 when none", () => {
    const missions = [
      mission({ kind: "specific", targetUserId: "g0", points: 30 }),
      mission({ kind: "specific", targetUserId: "ghost", points: 99 }),
      mission({ audience: "only", audienceUsers: ["g0", "g1"], points: 5 }),
      mission({ points: 50 }),
      mission({ audience: "only", audienceUsers: ["g1"], recipients: "all", points: 60 }),
    ];
    const m = mandatoryPointsByGuest(missions, guests(3));
    expect([...m.entries()]).toEqual([["g0", 35], ["g1", 5], ["g2", 0]]);
  });
});
