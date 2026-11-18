export type NewMissionKind = "individual" | "specific" | "group" | "duel";

const TITLES: Record<NewMissionKind, string> = {
  individual: "Nuova missione individuale",
  specific: "Nuova missione specifica",
  group: "Nuova missione di gruppo",
  duel: "Nuovo duello",
};

/** Title of the "new mission" popup (and aria-label of its + button). */
export function newMissionTitle(kind: NewMissionKind): string {
  return TITLES[kind];
}
