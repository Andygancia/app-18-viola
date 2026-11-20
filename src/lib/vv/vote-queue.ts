import type { OpenVote } from "@/lib/missions/vote";

/** The vote to show now: the one closing first among those still open and not answered on this device. */
export function nextVote(votes: OpenVote[], answered: Set<number>, nowMs: number): OpenVote | null {
  let best: OpenVote | null = null;
  let bestAt = Infinity;
  for (const v of votes) {
    const at = Date.parse(v.closesAt);
    if (answered.has(v.pollId) || !(at > nowMs)) continue;
    if (at < bestAt) {
      best = v;
      bestAt = at;
    }
  }
  return best;
}
