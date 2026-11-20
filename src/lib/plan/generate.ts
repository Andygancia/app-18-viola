import {
  audienceAllows,
  buildGroups,
  pickTeamFor,
  shuffle,
  type Audiences,
  type Rng,
} from "@/lib/missions/assign";
import { pickPointsMissions, planLevel } from "@/lib/plan/points";

export type PlanMission = {
  id: number;
  kind: "individual" | "specific" | "group" | "duel";
  recipients: "normal" | "all" | "random";
  randomCount: number | null;
  audience: "all" | "except" | "only";
  audienceUsers: string[];
  targetUserId: string | null;
  suggestedAt: string | null;
  points: number;
};

export type PlanInput = {
  /** Eligible guests (role guest, not host, not disabled), arrived or not. */
  guests: string[];
  /** Active missions only. */
  missions: PlanMission[];
  individualPerPlayer: number;
  groupSize: number;
  /** Teams to keep (members not in `guests` are dropped, missing guests added). */
  existingTeams?: string[][];
  windowStart: string;
  windowEnd: string;
};

export type PlanRow = {
  missionId: number;
  target: "user" | "group" | "all" | "random" | "duel";
  userId?: string;
  /** Second duellist; set only for target "duel". */
  userId2?: string;
  /** Index into `PlanOutput.teams`. */
  teamIndex?: number;
  randomCount?: number;
  /** Points of the mission; set on every `user` row. */
  points?: number;
  plannedAt: string;
};

export type PlanOutput = { teams: string[][]; rows: PlanRow[]; level: number };

const MINUTE = 60_000;
const ATTEMPTS = 25;
const REPAIR_PASSES = 20;

type RowDraft = Omit<PlanRow, "plannedAt">;
/**
 * Rows that share one time. `keys` are the recipients (`u:` user, `t:` team) for the
 * gap rule, plus `d:` keys whose slots only need distinct minutes.
 */
type Slot = { rows: RowDraft[]; keys: string[]; fixed: number | null };
type Window = { start: number; end: number };

/** Whole minutes (as epoch minutes) inside [startIso, endIso]; null if there is none. */
function wholeMinutes(startIso: string, endIso: string): Window | null {
  const start = Math.ceil(Date.parse(startIso) / MINUTE);
  const end = Math.floor(Date.parse(endIso) / MINUTE);
  return end >= start ? { start, end } : null;
}

const toIso = (minute: number) => new Date(minute * MINUTE).toISOString();

/** A suggested time, rounded to the minute, when it lies inside the window. */
function fixedMinute(
  suggestedAt: string | null,
  startIso: string,
  endIso: string,
  win: Window,
): number | null {
  if (!suggestedAt) return null;
  const t = Date.parse(suggestedAt);
  if (Number.isNaN(t) || t < Date.parse(startIso) || t > Date.parse(endIso)) return null;
  return Math.min(win.end, Math.max(win.start, Math.round(t / MINUTE)));
}

/**
 * Strata over the span + 1 whole minutes of [0, span]. When there are at least as
 * many minutes as strata, they are disjoint, non-empty minute ranges, so every
 * sampled minute is distinct. Otherwise (more slots than minutes) the strata are
 * fractional and neighbouring ones may share a minute.
 */
function strata(n: number, span: number) {
  const minutes = span + 1;
  const disjoint = n <= minutes;
  const lo = (i: number) =>
    disjoint ? Math.floor((i * minutes) / n) : Math.ceil((i * span) / n);
  const hi = (i: number) =>
    disjoint ? Math.floor(((i + 1) * minutes) / n) - 1 : Math.floor(((i + 1) * span) / n);
  /** A uniformly random whole minute inside stratum i. */
  const sample = (i: number, rng: Rng) => {
    const a = lo(i);
    const b = hi(i);
    if (a > b) return Math.round(((i + 0.5) * span) / n);
    return a + Math.floor(rng() * (b - a + 1));
  };
  /** The stratum holding minute offset t. */
  const of = (t: number) => {
    let i = Math.min(n - 1, Math.floor((t * n) / minutes));
    while (i > 0 && lo(i) > t) i--;
    while (i < n - 1 && lo(i + 1) <= t) i++;
    return i;
  };
  return { sample, of };
}

/**
 * One time per slot, in epoch minutes inside [start, end].
 *
 * Spread: the window is cut into one stratum per slot; fixed slots occupy the
 * stratum they fall in and every free slot gets a random minute in its own free
 * stratum, so consecutive times are never more than two strata apart, and (with
 * at least one minute per slot) no two sampled minutes coincide.
 *
 * Gap: the sampled minutes are then dealt out to the free slots, most-constrained
 * recipients first, each picking at random among the minutes that keep
 * max(5, floor(span / (rows_for_recipient + 1) / 2)) from that recipient's other
 * rows (or the least-violating ones), then swaps repair what is left. Retries with
 * new orders keep the best deal.
 */
function schedule(slots: Pick<Slot, "keys" | "fixed">[], win: Window, rng: Rng): number[] {
  const n = slots.length;
  const span = win.end - win.start;
  if (n === 0) return [];
  if (span === 0) return slots.map(() => win.start);

  const count = new Map<string, number>();
  for (const s of slots) for (const k of s.keys) count.set(k, (count.get(k) ?? 0) + 1);
  const gapOf = new Map<string, number>();
  for (const [k, c] of count) {
    gapOf.set(k, k.startsWith("d:") ? 1 : Math.max(5, Math.floor(span / (c + 1) / 2)));
  }

  const bins = strata(n, span);
  const out: number[] = new Array(n);
  const free: number[] = [];
  const occupied = new Set<number>();
  slots.forEach((s, i) => {
    if (s.fixed === null) {
      free.push(i);
      return;
    }
    out[i] = s.fixed;
    occupied.add(bins.of(s.fixed - win.start));
  });
  const chosen = shuffle(
    Array.from({ length: n }, (_, i) => i).filter((i) => !occupied.has(i)),
    rng,
  )
    .slice(0, free.length)
    .sort((a, b) => a - b);
  const times = chosen.map((i) => win.start + bins.sample(i, rng));

  const weight = (i: number) => slots[i].keys.reduce((sum, k) => sum + count.get(k)!, 0);
  const violation = (keys: string[], t: number, placed: Map<string, number[]>) => {
    let v = 0;
    for (const k of keys) {
      const gap = gapOf.get(k)!;
      for (const p of placed.get(k) ?? []) v += Math.max(0, gap - Math.abs(t - p));
    }
    return v;
  };

  const slotsOf = new Map<string, number[]>();
  slots.forEach((s, i) => {
    for (const k of s.keys) slotsOf.set(k, [...(slotsOf.get(k) ?? []), i]);
  });
  /** Gap shortfall of slot i at minute t against its recipients' other slots (but `skip`). */
  const pressure = (cur: number[], i: number, t: number, skip: number) => {
    let v = 0;
    for (const k of slots[i].keys) {
      const gap = gapOf.get(k)!;
      for (const s of slotsOf.get(k)!) {
        if (s !== i && s !== skip) v += Math.max(0, gap - Math.abs(t - cur[s]));
      }
    }
    return v;
  };
  const totalCost = (cur: number[]) =>
    slots.reduce((sum, _, i) => sum + pressure(cur, i, cur[i], -1), 0);

  /**
   * Hill climbing on the deal: swap the minutes of two free slots while that
   * lowers the shortfall. Swaps keep the set of minutes, hence the spread.
   */
  const repair = (cur: number[]) => {
    for (let pass = 0; pass < REPAIR_PASSES; pass++) {
      let improved = false;
      for (const i of free) {
        if (pressure(cur, i, cur[i], -1) === 0) continue;
        let bestJ = -1;
        let bestDelta = 0;
        for (const j of free) {
          if (j === i || cur[j] === cur[i]) continue;
          const delta =
            pressure(cur, i, cur[j], j) +
            pressure(cur, j, cur[i], i) -
            pressure(cur, i, cur[i], j) -
            pressure(cur, j, cur[j], i);
          if (delta < bestDelta) {
            bestDelta = delta;
            bestJ = j;
          }
        }
        if (bestJ >= 0) {
          [cur[i], cur[bestJ]] = [cur[bestJ], cur[i]];
          improved = true;
        }
      }
      if (!improved) return;
    }
  };

  let best: { cur: number[]; cost: number } | null = null;
  for (let attempt = 0; attempt < ATTEMPTS && (best === null || best.cost > 0); attempt++) {
    const placed = new Map<string, number[]>();
    const place = (keys: string[], t: number) => {
      for (const k of keys) placed.set(k, [...(placed.get(k) ?? []), t]);
    };
    slots.forEach((s) => {
      if (s.fixed !== null) place(s.keys, s.fixed);
    });
    const avail = [...times];
    const cur = [...out];
    let greedyCost = 0;
    for (const i of shuffle(free, rng).sort((a, b) => weight(b) - weight(a))) {
      let low = Infinity;
      let candidates: number[] = [];
      for (let j = 0; j < avail.length; j++) {
        const v = violation(slots[i].keys, avail[j], placed);
        if (v < low) {
          low = v;
          candidates = [j];
        } else if (v === low) candidates.push(j);
      }
      const j = candidates[Math.floor(rng() * candidates.length)];
      const t = avail.splice(j, 1)[0];
      cur[i] = t;
      place(slots[i].keys, t);
      greedyCost += low;
    }
    if (greedyCost > 0) repair(cur);
    const cost = greedyCost > 0 ? totalCost(cur) : 0;
    if (best === null || cost < best.cost) best = { cur, cost };
  }
  return best!.cur;
}

function audiencesOf(missions: PlanMission[]): Audiences {
  return new Map(
    missions
      .filter((m) => m.audience !== "all")
      .map((m) => [
        m.id,
        { audience: m.audience as "except" | "only", userIds: new Set(m.audienceUsers) },
      ]),
  );
}

/**
 * Existing teams (restricted to guests, empty ones dropped) plus each missing guest
 * in the smallest team not holding a group mission they are excluded from;
 * otherwise fresh teams from `buildGroups`.
 */
function planTeams(input: PlanInput, audiences: Audiences, rng: Rng): string[][] {
  const guestSet = new Set(input.guests);
  const placed = new Set<string>();
  const teams: string[][] = [];
  for (const team of input.existingTeams ?? []) {
    const members = team.filter((id) => guestSet.has(id) && !placed.has(id));
    members.forEach((id) => placed.add(id));
    if (members.length > 0) teams.push(members);
  }
  if (teams.length === 0) {
    return buildGroups(input.guests, Math.max(1, input.groupSize), rng);
  }

  const exceptGroupMissions = input.missions.filter(
    (m) => m.kind === "group" && m.audience === "except",
  );
  for (const userId of input.guests) {
    if (placed.has(userId)) continue;
    const exclusions = new Map<number, Set<string>>();
    teams.forEach((members, i) => {
      const set = new Set<string>();
      for (const m of exceptGroupMissions) {
        if (audienceAllows(audiences, m.id, members)) m.audienceUsers.forEach((u) => set.add(u));
      }
      exclusions.set(i, set);
    });
    const sizes = teams.map((t, i) => ({ groupId: i, size: t.length }));
    teams[pickTeamFor(sizes, userId, exclusions, rng)!].push(userId);
    placed.add(userId);
  }
  return teams;
}

/**
 * Two distinct candidates for one duel: first avoiding pairs already in `used`
 * (key = the two ids sorted, joined with "|"), then the least loaded (sum of
 * `load`), random among ties. Pure: the caller records the pair in `used`/`load`.
 */
export function pickDuelPair(
  candidates: string[],
  used: Set<string>,
  load: Map<string, number>,
  rng: Rng,
): [string, string] | null {
  const ids = [...new Set(candidates)];
  if (ids.length < 2) return null;
  let bestCost: [number, number] | null = null;
  let best: [string, string][] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const [a, b] = [ids[i], ids[j]];
      const key = [a, b].sort().join("|");
      const cost: [number, number] = [used.has(key) ? 1 : 0, (load.get(a) ?? 0) + (load.get(b) ?? 0)];
      if (
        bestCost === null ||
        cost[0] < bestCost[0] ||
        (cost[0] === bestCost[0] && cost[1] < bestCost[1])
      ) {
        bestCost = cost;
        best = [[a, b]];
      } else if (cost[0] === bestCost[0] && cost[1] === bestCost[1]) best.push([a, b]);
    }
  }
  return best[Math.floor(rng() * best.length)];
}

/**
 * Points each guest must receive anyway: their `specific` missions plus the
 * `individual` normal-recipient missions whose "only" audience lists them.
 */
export function mandatoryPointsByGuest(
  missions: PlanMission[],
  guests: string[],
): Map<string, number> {
  const out = new Map(guests.map((g) => [g, 0]));
  const add = (userId: string | null, points: number) => {
    if (userId !== null && out.has(userId)) out.set(userId, out.get(userId)! + points);
  };
  for (const m of missions) {
    if (m.kind === "specific") add(m.targetUserId, m.points);
    else if (m.kind === "individual" && m.recipients === "normal" && m.audience === "only") {
      for (const u of new Set(m.audienceUsers)) add(u, m.points);
    }
  }
  return out;
}

export function generatePlan(input: PlanInput, rng: Rng): PlanOutput {
  const { guests, missions, windowStart, windowEnd } = input;
  const guestSet = new Set(guests);
  const audiences = audiencesOf(missions);
  const allows = (missionId: number, userIds: string[]) =>
    audienceAllows(audiences, missionId, userIds);
  const start = Math.ceil(Date.parse(windowStart) / MINUTE);
  // A window holding no whole minute collapses onto its first minute after start.
  const win = wholeMinutes(windowStart, windowEnd) ?? { start, end: start };
  const fixedOf = (m: PlanMission) => fixedMinute(m.suggestedAt, windowStart, windowEnd, win);

  const teams = planTeams(input, audiences, rng);
  const slots: Slot[] = [];
  const pointsOf = new Map(missions.map((m) => [m.id, m.points]));
  const userSlot = (missionId: number, userId: string, fixed: number | null = null) =>
    slots.push({
      rows: [{ missionId, target: "user", userId, points: pointsOf.get(missionId) }],
      keys: [`u:${userId}`],
      fixed,
    });

  // Individual, normal recipients: every guest gets the same achievable points.
  const perPlayer = Math.max(0, input.individualPerPlayer);
  const pool = missions.filter(
    (m) => m.kind === "individual" && m.recipients === "normal" && m.audience !== "only",
  );
  const mandatory = mandatoryPointsByGuest(missions, guests);
  const level = planLevel({
    poolPoints: pool.map((m) => m.points),
    perPlayer,
    mandatoryByGuest: guests.map((g) => mandatory.get(g)!),
  });
  const usage = new Map<number, number>();
  for (const g of shuffle(guests, rng)) {
    const picks = pickPointsMissions(
      {
        pool: pool
          .filter((m) => allows(m.id, [g]))
          .map((m) => ({ id: m.id, points: m.points })),
        target: level - mandatory.get(g)!,
        perPlayer,
        usage,
      },
      rng,
    );
    for (const id of picks) {
      usage.set(id, (usage.get(id) ?? 0) + 1);
      userSlot(id, g);
    }
  }

  const duelUsed = new Set<string>();
  const duelLoad = new Map<string, number>();

  for (const m of missions) {
    if (m.kind === "duel") {
      if (m.recipients === "all") {
        slots.push({
          rows: [{ missionId: m.id, target: "all" }],
          keys: guests.filter((g) => allows(m.id, [g])).map((g) => `u:${g}`),
          fixed: fixedOf(m),
        });
      } else if (m.recipients === "random") {
        slots.push({
          rows: [{ missionId: m.id, target: "random", randomCount: Math.max(1, m.randomCount ?? 1) }],
          keys: [],
          fixed: fixedOf(m),
        });
      } else {
        // "only" audiences list the duellists; either way the audience filters the guests.
        const pair = pickDuelPair(
          guests.filter((g) => allows(m.id, [g])),
          duelUsed,
          duelLoad,
          rng,
        );
        if (pair) {
          const [a, b] = pair;
          duelUsed.add([a, b].sort().join("|"));
          for (const id of pair) duelLoad.set(id, (duelLoad.get(id) ?? 0) + 1);
          slots.push({
            rows: [{ missionId: m.id, target: "duel", userId: a, userId2: b }],
            keys: [`u:${a}`, `u:${b}`],
            fixed: fixedOf(m),
          });
        }
      }
      continue;
    }

    if (m.kind === "specific") {
      // `recipients` may hold a legacy wave mode: specific always goes to its target.
      if (m.targetUserId) userSlot(m.id, m.targetUserId, fixedOf(m));
      continue;
    }

    if (m.kind === "individual") {
      if (m.recipients === "all") {
        // Reaches every allowed guest, so it is spaced against each one's rows.
        slots.push({
          rows: [{ missionId: m.id, target: "all" }],
          keys: guests.filter((g) => allows(m.id, [g])).map((g) => `u:${g}`),
          fixed: fixedOf(m),
        });
      } else if (m.recipients === "random") {
        // Recipients are drawn at release time, so there is nobody to space it against.
        slots.push({
          rows: [{ missionId: m.id, target: "random", randomCount: Math.max(1, m.randomCount ?? 1) }],
          keys: [],
          fixed: fixedOf(m),
        });
      } else if (m.audience === "only") {
        for (const userId of new Set(m.audienceUsers)) {
          if (guestSet.has(userId)) userSlot(m.id, userId);
        }
      }
      continue;
    }

    // Group missions: only the teams the audience allows.
    const allowed = teams.map((_, i) => i).filter((i) => allows(m.id, teams[i]));
    if (allowed.length === 0) continue;
    if (m.recipients === "normal") {
      for (const i of allowed) {
        slots.push({
          rows: [{ missionId: m.id, target: "group", teamIndex: i }],
          // Each team at a different minute, even when slots outnumber minutes.
          keys: [`t:${i}`, `d:${m.id}`],
          fixed: null,
        });
      }
      continue;
    }
    const chosen =
      m.recipients === "all"
        ? allowed
        : shuffle(allowed, rng)
            .slice(0, Math.max(1, m.randomCount ?? 1))
            .sort((a, b) => a - b);
    slots.push({
      rows: chosen.map((i) => ({ missionId: m.id, target: "group" as const, teamIndex: i })),
      keys: chosen.map((i) => `t:${i}`),
      fixed: fixedOf(m),
    });
  }

  const times = schedule(slots, win, rng);
  const rows = slots
    .flatMap((s, i) => s.rows.map((r) => ({ ...r, plannedAt: toIso(times[i]) })))
    .sort((a, b) => (a.plannedAt < b.plannedAt ? -1 : a.plannedAt > b.plannedAt ? 1 : 0));
  return { teams, rows, level };
}

/**
 * Times for a guest added after generation: in the part of the window not yet
 * passed, or in the next 30 minutes when no whole minute of it is left.
 * One time per mission id, in the same order.
 */
export function planTimesForLateGuest(
  input: { individualMissionIds: number[]; windowStart: string; windowEnd: string; now: string },
  rng: Rng,
): string[] {
  const { individualMissionIds: ids, windowStart, windowEnd, now } = input;
  if (ids.length === 0) return [];
  const nowMs = Date.parse(now);
  const from = new Date(Math.max(nowMs, Date.parse(windowStart))).toISOString();
  const win =
    (nowMs < Date.parse(windowEnd) ? wholeMinutes(from, windowEnd) : null) ??
    wholeMinutes(now, new Date(nowMs + 30 * MINUTE).toISOString())!;
  return schedule(
    ids.map(() => ({ keys: ["guest"], fixed: null })),
    win,
    rng,
  ).map(toIso);
}
