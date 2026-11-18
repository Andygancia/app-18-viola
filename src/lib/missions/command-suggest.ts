import { MISSION_COMMANDS, type MissionCommand } from "@/lib/missions/commands";

/**
 * The `/query` being typed right before the caret: a `/` at the start of the text or after
 * whitespace, followed only by `[a-z-]` characters up to the caret. Null when there is none.
 */
export function findCommandQuery(text: string, caret: number): { start: number; query: string } | null {
  const match = /(^|\s)\/([a-z-]*)$/i.exec(text.slice(0, caret));
  if (!match) return null;
  return { start: match.index + match[1].length, query: match[2] };
}

/** Commands whose token (without `/`) starts with the query, case-insensitive; all for an empty query. */
export function filterCommands(query: string): MissionCommand[] {
  const q = query.toLowerCase();
  return MISSION_COMMANDS.filter((c) => c.token.slice(1).toLowerCase().startsWith(q));
}

/** Replaces text[start, caret) — the typed `/query` — with the token and one space. */
export function insertCommand(
  text: string,
  start: number,
  caret: number,
  token: string,
): { text: string; caret: number } {
  const inserted = `${token} `;
  return { text: text.slice(0, start) + inserted + text.slice(caret), caret: start + inserted.length };
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const TOKENS = new RegExp(MISSION_COMMANDS.map((c) => escapeRegExp(c.token)).join("|"), "gi");

/** Splits text into plain parts and command-token parts (case-insensitive), in order. */
export function splitHighlights(text: string): Array<{ text: string; command: boolean }> {
  const parts: Array<{ text: string; command: boolean }> = [];
  let last = 0;
  for (const m of text.matchAll(TOKENS)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), command: false });
    parts.push({ text: m[0], command: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), command: false });
  return parts;
}
