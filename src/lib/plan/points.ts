import { shuffle, type Rng } from "@/lib/missions/assign";

export type PoolItem = { id: number; points: number };

export function planLevel(input: {
  poolPoints: number[];
  perPlayer: number;
  mandatoryByGuest: number[];
}): number {
  const { poolPoints, perPlayer, mandatoryByGuest } = input;
  const base = poolPoints.length
    ? Math.round((perPlayer * poolPoints.reduce((s, p) => s + p, 0)) / poolPoints.length)
    : 0;
  return Math.max(base, ...mandatoryByGuest, 0);
}

type State = { sum: number; count: number; usage: number; ids: number[] };

export function pickPointsMissions(
  input: {
    pool: PoolItem[];
    target: number;
    perPlayer: number;
    usage: Map<number, number>;
  },
  rng: Rng,
): number[] {
  const target = Math.max(0, Math.floor(input.target));
  if (target === 0) return [];
  const items = shuffle(input.pool, rng);
  const key = (sum: number, count: number) => `${sum}:${count}`;
  const states = new Map<string, State>([[key(0, 0), { sum: 0, count: 0, usage: 0, ids: [] }]]);

  for (const item of items) {
    const u = input.usage.get(item.id) ?? 0;
    for (const s of [...states.values()]) {
      const sum = s.sum + item.points;
      if (sum > target) continue;
      const count = s.count + 1;
      const usage = s.usage + u;
      const k = key(sum, count);
      const existing = states.get(k);
      if (!existing || usage < existing.usage) {
        states.set(k, { sum, count, usage, ids: [...s.ids, item.id] });
      }
    }
  }

  let bestSum = 0;
  for (const s of states.values()) bestSum = Math.max(bestSum, s.sum);
  let best: State | null = null;
  for (const s of states.values()) {
    if (s.sum !== bestSum) continue;
    if (!best) {
      best = s;
      continue;
    }
    const d = Math.abs(s.count - input.perPlayer);
    const bd = Math.abs(best.count - input.perPlayer);
    if (d < bd || (d === bd && s.usage < best.usage)) best = s;
  }
  return best ? best.ids : [];
}
