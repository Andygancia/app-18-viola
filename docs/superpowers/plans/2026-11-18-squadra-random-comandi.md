# /squadra-random + menu comandi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add `/squadra-random` (random team drawn per assignment) and a `/` command menu with blue highlighting in the host mission fields.

**Architecture:** Migration 0033 adds `assignments.random_group_id` and extends the 0032 draw/notification triggers. A TS command registry drives both text resolution (guest/host loaders) and the dashboard `CommandField` (overlay highlight + suggestion popup).

**Tech Stack:** Next.js 16, React, Tailwind, Supabase Postgres, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-18-squadra-random-comandi-design.md` (and the earlier `2026-11-18-persona-random-design.md`)

## Global Constraints
- Tokens: `/persona-random`, `/squadra-random`; case-insensitive; all occurrences of a token in a text get the same value.
- Fallbacks: `una persona a caso`, `una squadra a caso`.
- Team name: `groups.name`, else `Squadra <id>`.
- Team candidates: groups with ≥1 member where `private.plan_present(user)`; exclude the assignment's group, the group of the assignment's user, and groups of users of other assignments with the same `duel_id`.
- Adding FK `assignments.random_group_id → groups` makes every PostgREST `groups(...)` embed through assignments ambiguous: change all to `groups!assignments_group_id_fkey(...)` (src, tests, scripts). Same lesson as 0032 with profiles.
- Never `next start`, never supabase `--linked/--remote`. Local Supabase only. `npm run test:int` alone (shared DB).
- Worktree: node_modules is a symlink, so `npm run build` fails there — skip build in the worktree (controller builds on main).

## Review Focus
1. Missions without tokens behave exactly as before (no draw, notification body unchanged).
2. Team mission with `/squadra-random`: own team never drawn; all members see same team.
3. Individual recipient without a team (teams not created) → drawn among all eligible teams; no teams at all → fallback.
4. Menu on iPhone/touch: tapping an item inserts the token; typing continues normally; Esc/blur closes.
5. Highlight overlay stays aligned with text while typing, scrolling a long description, and wrapping lines.

---

### Task 1: Migration 0033 — team draw

**Files:** Create `supabase/migrations/0033_squadra_random.sql`; Test `tests/integration/squadra-random-sql.test.ts` (patterns: `tests/integration/persona-random-sql.test.ts`).

**Interfaces — Produces:**
- Column `public.assignments.random_group_id bigint null references public.groups(id) on delete set null`, FK name `assignments_random_group_id_fkey`.
- `private.squadra_random_text(p_text text, p_group bigint) returns text` (same contract as `persona_random_text`, backslash-safe).
- `create or replace` of `private.assign_persona_random()` so it ALSO draws `random_group_id` when mission title/description contains `/squadra-random` (candidates per Global Constraints, `order by random() limit 1`). The persona draw and its trigger stay unchanged otherwise. Its WHEN/early-exit must let squadra-only missions through.
- `create or replace` of `private.resolve_persona_random()` so the body is resolved for both tokens (lookup assignment matching either token, same ordering as 0032, then apply both text functions).

- [ ] Step 1: failing tests — `draws a team other than the recipient's` (guest in team A, teams B,C present → B or C); `team mission excludes own team`; `no teams leaves null`; `team with no present members is not drawn`; `duel excludes both players' teams`; `both tokens in one mission draw both`; `notification body resolves team name` (and fallback `una squadra a caso`); `unnamed team shows Squadra <id>`; `missions without token unchanged`.
- [ ] Step 2: run → FAIL. Step 3: write migration, apply locally (`npx supabase migration up`, or `db reset`). Step 4: run focused + full `npm run test:int` → PASS. Step 5: commit `feat(db): /squadra-random draw per assignment (0033)`.

### Task 2: Command registry + resolution everywhere

**Files:** Create `src/lib/missions/commands.ts`; rename/replace `src/lib/missions/persona-random.ts` usage; tests `tests/unit/mission-commands.test.ts` (update `tests/unit/persona-random.test.ts` accordingly); modify `src/lib/missions/load.ts`, `src/app/host/review/page.tsx`, `src/lib/photos/proofs.ts`, `src/lib/guests/detail.ts`, `src/lib/missions/delete.ts` and any other `groups(` embed through assignments.

**Interfaces — Produces:**
- `export type MissionCommand = { token: string; label: string; description: string }`
- `export const MISSION_COMMANDS: MissionCommand[]` = `/persona-random` ("Persona a caso", "Al suo posto chi riceve la missione vede un invitato estratto a caso.") and `/squadra-random` ("Squadra a caso", "Al suo posto chi riceve la missione vede una squadra estratta a caso.").
- `export function resolveMissionCommands(text: string | null, drawn: { person: string | null; team: string | null }): string | null` — replaces both tokens with value or fallback.
- `export function teamLabel(group: { id: number; name: string | null }): string` (if an equivalent helper exists, reuse it).
- Loaders embed `random_group:groups!assignments_random_group_id_fkey(id, name)` alongside `random_person`.

- [ ] Step 1: unit tests for `resolveMissionCommands` (both tokens, case-insensitive, fallbacks, `$&` literal, null). Step 2: FAIL. Step 3: implement, switch all call sites from `resolvePersonaRandom` to `resolveMissionCommands`, fix `groups(` embeds. Step 4: integration case in `load-missions.test.ts` for a team token; `npm test`, `npm run test:int`, lint, tsc → PASS. Step 5: commit `feat: resolve /squadra-random in guest and host views`.

### Task 3: CommandField — `/` menu + blue highlight

**Files:** Create `src/components/host/CommandField.tsx`, `src/lib/missions/command-suggest.ts`; test `tests/unit/command-suggest.test.ts`; modify `src/components/host/MissionForm.tsx` (title input + description textarea use CommandField; replace the persona hint with one line mentioning that typing `/` shows the commands).

**Interfaces:**
- Consumes `MISSION_COMMANDS`.
- Produces pure helpers: `findCommandQuery(text: string, caret: number): { start: number; query: string } | null` (a `/` at start or after whitespace, followed by `[a-z-]*` up to the caret); `filterCommands(query: string): MissionCommand[]` (prefix match on token without `/`, case-insensitive; empty query → all); `insertCommand(text, start, caret, token): { text: string; caret: number }` (replaces `/query` with token + one space); `splitHighlights(text): Array<{ text: string; command: boolean }>`.
- `CommandField` props: `{ as: "input" | "textarea"; name: string; defaultValue: string; ...native attrs used today (placeholder, required, maxLength, rows, className) }`. Stays uncontrolled-compatible with the form: the real `<input>/<textarea>` keeps `name`, and setting value programmatically must dispatch an `input` event so MissionForm's dirty tracking (onInput/onChange on the form) still fires.
- Highlight: overlay technique — a mirror layer behind the field with identical font/padding/border/wrapping, rendering `splitHighlights` with commands in blue (e.g. `text-blue-600 bg-blue-50 rounded`), field text transparent with visible caret (`caret-zinc-900`), scroll synced for textarea.
- Menu: absolutely positioned list under the field; items show token in blue + label + description; ArrowUp/Down move, Enter/Tab insert (prevent form submit), Esc closes; mouse/touch: `onMouseDown`/`onPointerDown` with `preventDefault` so focus stays; closes on blur.

- [ ] Step 1: unit tests for the four helpers (e.g. `findCommandQuery("ciao /pe", 8)` → `{start:5, query:"pe"}`; `findCommandQuery("a/b", 3)` → null; `filterCommands("sq")` → only squadra; `insertCommand("ciao /pe", 5, 8, "/persona-random")` → `"ciao /persona-random "`, caret 21; `splitHighlights` marks both tokens case-insensitively). Step 2: FAIL. Step 3: implement helpers + component, wire in MissionForm. Step 4: `npm test`, lint, tsc → PASS; browser check with `npm run dev` if possible. Step 5: commit `feat(host): / command menu and blue highlight in mission fields`.
