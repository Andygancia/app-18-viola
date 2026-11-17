export type DuelOutcome = "won" | "lost" | "open";

const BADGES: Record<DuelOutcome, string> = {
  won: "Duello · vinto",
  lost: "Duello · perso",
  open: "Duello · aperto",
};

export function duelBadge(outcome: DuelOutcome): string {
  return BADGES[outcome];
}
