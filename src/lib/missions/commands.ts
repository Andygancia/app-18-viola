export type MissionCommand = { token: string; label: string; description: string };

export const MISSION_COMMANDS: MissionCommand[] = [
  {
    token: "/persona-random",
    label: "Persona a caso",
    description: "Al suo posto chi riceve la missione vede un invitato estratto a caso.",
  },
  {
    token: "/squadra-random",
    label: "Squadra a caso",
    description: "Al suo posto chi riceve la missione vede una squadra estratta a caso.",
  },
  {
    token: "/votazione",
    label: "Votazione",
    description: "Decidono gli altri invitati votando dalla loro app.",
  },
];

export const PERSONA_RANDOM_FALLBACK = "una persona a caso";
export const SQUADRA_RANDOM_FALLBACK = "una squadra a caso";

/** Display name of a team: its name, or `Squadra <id>` while unnamed. */
export function teamLabel(group: { id: number; name: string | null }): string {
  return group.name?.trim() || `Squadra ${group.id}`;
}

/**
 * Replaces every command token (case-insensitive) with what was drawn for the assignment,
 * or with a generic fallback when nothing was drawn. Replacements are literal ($& is not special).
 */
export function resolveMissionCommands(
  text: string | null,
  drawn: { person: string | null; team: string | null },
): string | null {
  if (text === null) return null;
  const person = drawn.person ?? PERSONA_RANDOM_FALLBACK;
  const team = drawn.team ?? SQUADRA_RANDOM_FALLBACK;
  const replaced = text.replace(/\/persona-random/gi, () => person).replace(/\/squadra-random/gi, () => team);
  return hasVoteCommand(replaced) ? replaced.replace(VOTE_TOKEN, "").replace(/ {2,}/g, " ").trim() : replaced;
}

const VOTE_TOKEN = /\/votazione/gi;

/** True when the text contains the /votazione token (case-insensitive). */
export function hasVoteCommand(text: string | null): boolean {
  return text !== null && /\/votazione/i.test(text);
}
