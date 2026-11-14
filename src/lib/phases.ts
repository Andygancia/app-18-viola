import type { Phase } from "@/lib/types";

export const PHASES: Phase[] = ["arrival", "missions", "finished"];

export type PhaseStatus = "done" | "current" | "upcoming";

export function phaseStatus(step: Phase, current: Phase): PhaseStatus {
  const diff = PHASES.indexOf(step) - PHASES.indexOf(current);
  return diff < 0 ? "done" : diff === 0 ? "current" : "upcoming";
}
