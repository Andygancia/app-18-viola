import type { LeaderboardRow } from "@/lib/leaderboard";

export type PodiumSlots = {
  left: LeaderboardRow | null;
  center: LeaderboardRow | null;
  right: LeaderboardRow | null;
  rest: LeaderboardRow[];
};

/**
 * Podium layout from the ranked rows (the RPC orders by points, then name): 2nd on the left,
 * 1st in the centre, 3rd on the right, position 4 onwards in `rest`. Ties keep the list order.
 */
export function podiumSlots(rows: LeaderboardRow[]): PodiumSlots {
  return {
    left: rows[1] ?? null,
    center: rows[0] ?? null,
    right: rows[2] ?? null,
    rest: rows.slice(3),
  };
}
