export type Rng = () => number;

/** Fisher-Yates; returns a new array. */
export function shuffle<T>(items: T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function pickIndividualMissions(
  poolIds: number[],
  playerIds: string[],
  perPlayer: number,
  rng: Rng,
  existingUsage?: Map<number, number>,
  isEligible?: (missionId: number, playerId: string) => boolean,
): Map<string, number[]> {
  const usage = new Map<number, number>();
  for (const id of poolIds) usage.set(id, existingUsage?.get(id) ?? 0);
  const result = new Map<string, number[]>();
  const take = Math.min(perPlayer, poolIds.length);

  for (const player of shuffle(playerIds, rng)) {
    // Shuffle first so the (stable) sort breaks ties randomly.
    const ordered = shuffle(poolIds, rng)
      .sort((a, b) => usage.get(a)! - usage.get(b)!)
      .filter((id) => !isEligible || isEligible(id, player));
    const chosen = ordered.slice(0, take);
    for (const id of chosen) usage.set(id, usage.get(id)! + 1);
    result.set(player, chosen);
  }
  return result;
}

export function buildGroups(playerIds: string[], groupSize: number, rng: Rng): string[][] {
  const n = playerIds.length;
  if (n === 0) return [];
  const k = Math.max(1, Math.round(n / groupSize));
  const groups: string[][] = Array.from({ length: k }, () => []);
  shuffle(playerIds, rng).forEach((id, i) => groups[i % k].push(id));
  return groups;
}

export function pickSmallestGroup(
  groupSizes: { groupId: number; size: number }[],
  rng: Rng,
): number | null {
  if (groupSizes.length === 0) return null;
  const min = Math.min(...groupSizes.map((g) => g.size));
  const smallest = groupSizes.filter((g) => g.size === min);
  return smallest[Math.floor(rng() * smallest.length)].groupId;
}
