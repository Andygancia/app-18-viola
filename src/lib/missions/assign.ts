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

export type Audiences = Map<number, { audience: "except" | "only"; userIds: Set<string> }>;

/**
 * Whether a mission may go to a player (one user id) or a team (its members):
 * "except" needs no member in the list, "only" needs at least one.
 */
export function audienceAllows(audiences: Audiences, missionId: number, userIds: string[]): boolean {
  const a = audiences.get(missionId);
  if (!a) return true;
  const hit = userIds.some((id) => a.userIds.has(id));
  return a.audience === "except" ? !hit : hit;
}

/**
 * Smallest team among those holding no group mission the player is excluded from;
 * the plain smallest team if every team conflicts.
 */
export function pickTeamFor(
  sizes: { groupId: number; size: number }[],
  userId: string,
  exclusions: Map<number, Set<string>>,
  rng: Rng,
): number | null {
  const free = sizes.filter((g) => !exclusions.get(g.groupId)?.has(userId));
  return pickSmallestGroup(free.length > 0 ? free : sizes, rng);
}
