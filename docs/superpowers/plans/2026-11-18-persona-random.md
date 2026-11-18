# /persona-random Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The token `/persona-random` in a mission title/description is replaced, per assignment, by the name of a guest drawn once at delivery.

**Architecture:** Migration 0032 adds `assignments.random_person_id`, filled by an AFTER INSERT row trigger (so both rows of a duel insert are visible) whenever the mission text contains the token. A BEFORE INSERT trigger on `notifications` resolves the token in notification bodies using the recipient's newest assignment, so `release_due_plan`/`release_duel_row`/`notify_specific_assignment` stay untouched. A TS helper resolves the token in the guest mission loader and host pages.

**Tech Stack:** Next.js 16, Supabase Postgres (plpgsql), Vitest (unit + integration with local Supabase).

**Spec:** `docs/superpowers/specs/2026-11-18-persona-random-design.md`

## Global Constraints

- Token: `/persona-random`, matched case-insensitively; every occurrence in a text gets the same name.
- Fallback text when nobody is drawable or the drawn profile was deleted: `una persona a caso`.
- Name shown = `nickname` if set, else `display_name` (same as `publicName` in `src/lib/leaderboard.ts`).
- Candidates: `private.plan_present(id)` true (guest, not host, not disabled, checked in), excluding the assignment's user, all members of the assignment's group, and all users of other assignments with the same `duel_id`.
- Dev checks only with `npm run dev` (local Supabase). NEVER `next start` (loads production env). No production migration or push in this plan.
- Integration tests wipe the local DB (resetDb); recreate a local host with `scripts/create-host.mjs` afterwards.

## Review Focus

1. Duel: the two players must never be drawn for each other → Task 1 test `duel players are not drawn for each other`.
2. No eligible candidate (only the recipient checked in) → assignment still created, `random_person_id` null, UI/notification show `una persona a caso` → Task 1 + Task 2 tests.
3. Team mission: no team member drawn; all members see the same name → Task 1 test.
4. Missions without the token are untouched (no draw, notification body unchanged) → Task 1 test.
5. Host edits mission text after delivery adding the token → existing assignments have no draw; UI shows fallback, not raw token → Task 2 test `resolves to fallback when id missing`.

---

### Task 1: Migration 0032 — draw + notification resolution

**Files:**
- Create: `supabase/migrations/0032_persona_random.sql`
- Test: `tests/integration/persona-random-sql.test.ts` (follow patterns of `tests/integration/plan-release.test.ts`, `duel-plan.test.ts`, `helpers.ts`)

**Interfaces:**
- Produces: column `public.assignments.random_person_id uuid null references public.profiles(id) on delete set null`, FK name `assignments_random_person_id_fkey`.
- Produces: `private.persona_random_text(p_text text, p_person uuid) returns text` — replaces token (case-insensitive, all occurrences) with name or `una persona a caso`; returns input unchanged when it has no token; null-safe.
- Produces: trigger `assign_persona_random` AFTER INSERT ON assignments FOR EACH ROW (name sorts before `notify_specific_assignment`, so the draw happens before that notification). If mission title or description contains the token (`~*`) and `random_person_id` is null: pick `order by random() limit 1` among candidates (Global Constraints) and `update` the row.
- Produces: trigger `resolve_persona_random` BEFORE INSERT ON notifications FOR EACH ROW: if `new.body ~* '/persona-random'`, take the newest assignment (order by released_at desc nulls last, id desc) where `user_id = new.user_id` or `group_id` is a group of `new.user_id`, whose mission text contains the token; `new.body := private.persona_random_text(new.body, that.random_person_id)`. No assignment found → fallback text.
- Both functions `security definer`, `set search_path = public`; revoke execute from public/anon/authenticated where applicable.
- `reset_evening`: no change needed (assignments are deleted). Check `delete.ts` / RLS: guests must be able to read the drawn person's `profiles` row (display_name, nickname) — verify existing profiles select policy allows it; if not, add the narrowest policy.

- [ ] **Step 1: Write failing tests** in `persona-random-sql.test.ts`:
  - `draws a present guest other than the recipient` — 3 checked-in guests, individual mission titled `Selfie con /persona-random`, insert assignment for A → `random_person_id` ∈ {B, C}.
  - `no candidates leaves null` — only A checked in → `random_person_id` null, assignment exists.
  - `missions without token are not drawn` → null.
  - `excludes disabled, hosts and not checked-in` — only such profiles besides A → null.
  - `team mission excludes team members` — group {A,B}, C present → `random_person_id = C`.
  - `duel players are not drawn for each other` — release a duel row via `release_due_plan` with A, B, C present (loop 10 times with fresh data or assert over several duels): each duel assignment's person ∉ {A, B}.
  - `notification body is resolved` — release a plan row for a token mission → A's `wave_released` notification body equals `Selfie con <nickname or name of drawn person>`; with no candidates → `Selfie con una persona a caso`.
  - `notification without token unchanged`.
- [ ] **Step 2:** Run `npm run test:int -- persona-random-sql` → FAIL (column missing).
- [ ] **Step 3:** Write the migration; apply locally with `npx supabase db reset` or `npx supabase migration up` (local only, never `--linked`).
- [ ] **Step 4:** Run the test → PASS; run full `npm run test:int` → PASS.
- [ ] **Step 5:** Commit `feat(db): /persona-random draw per assignment (0032)`.

### Task 2: Guest-side resolution

**Files:**
- Create: `src/lib/missions/persona-random.ts`
- Test: `tests/unit/persona-random.test.ts`
- Modify: `src/lib/missions/load.ts` (select + map), `tests/integration/load-missions.test.ts` (one case)

**Interfaces:**
- Consumes: column/FK from Task 1.
- Produces: `export const PERSONA_RANDOM_TOKEN = "/persona-random"`, `export const PERSONA_RANDOM_FALLBACK = "una persona a caso"`, `export function hasPersonaRandom(text: string | null): boolean`, `export function resolvePersonaRandom(text: string | null, name: string | null): string | null`.

- [ ] **Step 1: Unit tests:** `resolvePersonaRandom("Selfie con /persona-random", "Marta") === "Selfie con Marta"`; case-insensitive (`/Persona-Random`); two occurrences both replaced; `resolvePersonaRandom("x /persona-random", null) === "x una persona a caso"` (`resolves to fallback when id missing`); text without token returned unchanged; `null` → `null`; `hasPersonaRandom` true/false cases.
- [ ] **Step 2:** `npm test -- persona-random` → FAIL.
- [ ] **Step 3:** Implement helper (regex `/\/persona-random/gi`).
- [ ] **Step 4:** In `loadMissions`, add `random_person_id, random_person:profiles!assignments_random_person_id_fkey(display_name, nickname)` to the select; card `title`/`description` = resolved with `publicName(random_person)` or null. This covers mission list, detail, home and full-screen alarm (they read `MissionCard`). Add integration case in `load-missions.test.ts`: token mission with drawn person → card title contains that person's public name and not the token; guest-role client (RLS) can read it.
- [ ] **Step 5:** `npm test`, `npm run test:int -- load-missions`, `npx tsc --noEmit` → PASS. Commit `feat(guest): show drawn person in /persona-random missions`.

### Task 3: Host-side resolution + hint

**Files:**
- Modify: `src/app/host/review/page.tsx:49` (select + render), `src/lib/guests/detail.ts:144` (select + map), `src/components/host/MissionForm.tsx` (hint under description field)

**Interfaces:**
- Consumes: `resolvePersonaRandom`, `hasPersonaRandom` from Task 2; FK name from Task 1.

- [ ] **Step 1:** Review page and guest detail: add `random_person:profiles!assignments_random_person_id_fkey(display_name, nickname)` inside the `assignments(...)` embed (beware: `profiles(...)` already embedded via user_id — disambiguate that one with `profiles!assignments_user_id_fkey` if PostgREST reports ambiguity) and show the resolved mission title. Extend existing tests that cover these loaders (`tests/integration/guest-detail.test.ts`, unit tests if the review mapping is pure) with one token case.
- [ ] **Step 2:** MissionForm: small muted helper text below the description textarea (and shared by the new-mission dialog if it reuses MissionForm): `Scrivi /persona-random nel nome o nella descrizione: chi riceve la missione vedrà al suo posto un invitato estratto a caso.`
- [ ] **Step 3:** `npm test`, `npm run test:int`, `npm run lint`, `npx tsc --noEmit`, `npm run build` → all PASS. Commit `feat(host): /persona-random in review, guest detail and form hint`.
- [ ] **Step 4:** Browser check with `npm run dev` (local DB): create token mission, deliver to a local test guest, confirm guest card shows a name and the review page resolves it.
