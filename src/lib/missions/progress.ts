import type { MissionData } from "./load";

export type MissionProgress = { completed: number; inReview: number };

/** How many of the guest's missions are approved (completed) and waiting for review. */
export function countMissionProgress(data: MissionData): MissionProgress {
  let completed = 0;
  let inReview = 0;
  for (const m of [...data.individual, ...data.specific, ...data.group, ...data.duel]) {
    // A duel proof is approved the moment it is sent: only winning the duel completes it.
    if (m.duel ? m.duel.outcome === "won" : m.status === "approved") completed++;
    else if (m.status === "pending" || m.status === "voting") inReview++;
  }
  return { completed, inReview };
}
