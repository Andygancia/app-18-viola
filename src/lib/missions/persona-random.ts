export const PERSONA_RANDOM_TOKEN = "/persona-random";
export const PERSONA_RANDOM_FALLBACK = "una persona a caso";

const TOKEN_RE = /\/persona-random/gi;

export function hasPersonaRandom(text: string | null): boolean {
  return text !== null && /\/persona-random/i.test(text);
}

/** Replaces every token with the drawn person's name, or the fallback text when nobody was drawn. */
export function resolvePersonaRandom(text: string | null, name: string | null): string | null {
  if (text === null) return null;
  const replacement = name ?? PERSONA_RANDOM_FALLBACK;
  return text.replace(TOKEN_RE, () => replacement);
}
