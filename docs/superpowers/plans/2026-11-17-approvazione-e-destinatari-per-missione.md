# Approvazione e destinatari per missione — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per-mission "Approva automaticamente" checkbox (not on duels) replacing the global setting, and the "Chi la riceve" picker inside each mission card replacing `/host/missions/audience`.

**Architecture:** New column `missions.auto_approve`; the `set_submission_status()` trigger reads it instead of `event_settings.auto_approve` (duels stay always approved). `upsertMissionCore` stores it; the `upsertMission` server action also saves the audience (via the existing `setMissionAudienceCore`) and returns the mission id. `MissionForm` gains the checkbox and an extracted `AudiencePicker`; the separate audience page and `AudienceCard` are deleted.

**Tech Stack:** Next.js 16 (App Router, server actions), Supabase Postgres (plpgsql triggers), Vitest (unit + integration against local Supabase), Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-17-approvazione-e-destinatari-per-missione-design.md`

## Global Constraints

- Migration file: `supabase/migrations/0027_mission_auto_approve.sql`; column `missions.auto_approve boolean not null default false`; existing rows copy `event_settings.auto_approve` (id = 1) at migration time.
- `event_settings.auto_approve` stays in the database, unused and not shown anywhere in the UI.
- Duel submissions are always `approved`; duel cards show **no** auto-approve checkbox.
- Specific missions show the checkbox but **no** "Chi la riceve" picker.
- New missions default to manual approval (checkbox unchecked) and audience "Tutti".
- Changing the checkbox never touches existing submissions.
- UI copy (Italian, exact): checkbox label `Approva automaticamente`; picker legend `Chi la riceve`; options `Tutti`, `Tutti tranne…`, `Solo…`.
- Local integration tests: `npm run test:int` (local Supabase must be running: `npx supabase status`; apply new migrations with `npx supabase migration up --local` — never `db push` to production in this plan).
- Never run `next start` (loads prod env); dev server only via `npm run dev` / preview launch config.

## Review Focus

1. Switching between "Tutti tranne…" and "Solo…" must not carry ticks over (would invert meaning) — preserve the `AudienceCard.changeAudience` rule in `AudiencePicker`.
2. After creating a new mission, the "Nuova missione" form must reset checkbox to unchecked and picker to "Tutti" with no ticks.
3. After saving an existing card, the page refresh must remount the card with saved values: the `MissionForm` `key` in `src/app/host/missions/page.tsx` must include `auto_approve`, `audience` and the sorted audience ids.
4. "Solo…" with nobody ticked must still show the red warning `Nessuno selezionato: questa missione non arriverà a nessuno` (from `audienceLabel`).
5. If the mission saves but the audience save fails, the card shows an error (not "Salvato").

---

### Task 1: Database — per-mission auto approve

**Files:**
- Create: `supabase/migrations/0027_mission_auto_approve.sql`
- Modify tests that set `event_settings.auto_approve` to expect approval: `tests/integration/missions.test.ts` (~lines 162-200), `tests/integration/notifications.test.ts` (~line 275, "auto approve does not notify"). Leave `duel.test.ts`, `reset.test.ts` and the leaderboard-reveal test (line ~296) alone: they still compile and pass against the kept column.
- Test: `tests/integration/missions.test.ts`

**Interfaces:**
- Produces: column `public.missions.auto_approve boolean not null default false`; trigger `set_submission_status()` (redefined from `0023_duel.sql:51-82`) sets `approved` when the submission's mission has `auto_approve = true` **or** `kind = 'duel'`, else `pending`; still forces `created_at := now()`.

- [ ] **Step 1: Write failing tests** in `missions.test.ts` (inside the describe that has `groupAssignment()`):
  - `"mission auto approve marks submission approved"`: get `{ ga, assignmentId }`, look up the assignment's `mission_id`, `admin.from("missions").update({ auto_approve: true })` on it; insert submission with `status: "rejected"` → `status === "approved"`, `reviewed_at` not null.
  - `"global auto approve no longer approves"`: set `event_settings.auto_approve = true`, mission flag left false → inserted submission `status === "pending"`.
  - `"turning mission auto approve on leaves pending proofs pending"`: insert submission (pending), then set mission `auto_approve = true` → re-select: still `pending`.
  - Rewrite the three existing tests that set `event_settings.auto_approve` ("auto approve marks submission approved", "core returns the stored status: approved with auto approve", "core treats a retry…") to set the mission's `auto_approve = true` instead. Do the same for `notifications.test.ts` "auto approve does not notify" (pass `auto_approve: true` into its `mission({...})` helper if it accepts row fields, otherwise update the row after creation).

- [ ] **Step 2: Run to verify they fail**
  Run: `npm run test:int -- tests/integration/missions.test.ts`
  Expected: FAIL (column `auto_approve` does not exist on `missions`).

- [ ] **Step 3: Write `0027_mission_auto_approve.sql`**: `alter table public.missions add column auto_approve boolean not null default false;` then `update public.missions set auto_approve = coalesce((select auto_approve from public.event_settings where id = 1), false) where kind <> 'duel';` then `create or replace function public.set_submission_status()` — same signature/security as 0023, auto decided by `select m.auto_approve or m.kind = 'duel' from assignments a join missions m … where a.id = new.assignment_id`. Italian header comment explaining that `event_settings.auto_approve` is no longer read. Apply locally: `npx supabase migration up --local`.

- [ ] **Step 4: Run tests**
  Run: `npm run test:int -- tests/integration/missions.test.ts tests/integration/notifications.test.ts tests/integration/duel.test.ts tests/integration/reset.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add supabase/migrations/0027_mission_auto_approve.sql tests/integration/missions.test.ts tests/integration/notifications.test.ts && git commit -m "feat(missions): per-mission auto approve in the database"`

---

### Task 2: Server — save auto approve + audience with the mission; drop global setting

**Files:**
- Modify: `src/lib/missions/manage.ts` (`MissionInput`, validation, `row`)
- Modify: `src/app/host/actions.ts` (`upsertMission` ~line 146, `updateSettings` ~line 87, `setMissionAudience` ~line 289)
- Modify: `src/components/host/SettingsForm.tsx`, `src/app/host/settings/page.tsx` (remove auto approve)
- Modify: `src/lib/missions/submit.ts:5` comment ("the per-mission auto_approve trigger decides it")
- Test: `tests/integration/missions.test.ts` (the `upsertMissionCore` describe, ~line 280)

**Interfaces:**
- Consumes: column from Task 1.
- Produces:
  - `MissionInput.autoApprove?: boolean`. Insert: stored as `autoApprove ?? false`; update: written only when provided. For `kind === "duel"` always stored `false`. A non-boolean value → `{ ok: false, error: "invalid" }`.
  - `upsertMission(input: MissionInput & { audience?: { audience: Audience; userIds: string[] } }): Promise<{ id: number; audienceError?: true }>` — throws on invalid mission as today; after a successful upsert, if `audience` is given and kind is not `specific`, calls `setMissionAudienceCore(supabase, { missionId: id, ...audience })`; a non-ok result or thrown error yields `audienceError: true` (mission stays saved). Revalidates `/host/missions` and `/home`.
  - `updateSettings` patch no longer has `autoApprove`; `SettingsForm`'s `Settings` type and the settings page select drop `auto_approve`.
  - `setMissionAudience` revalidates `/host/missions` instead of `/host/missions/audience` (kept exported; Task 3 stops using it from the UI — delete it there if no caller remains).

- [ ] **Step 1: Write failing tests** in the `upsertMissionCore` describe:
  - `"stores auto approve on create and keeps it when omitted on update"`: create individual with `autoApprove: true` → row `auto_approve === true`; update same id without `autoApprove` → still `true`; update with `autoApprove: false` → `false`.
  - `"new mission defaults to manual approval"`: create without `autoApprove` → `false`.
  - `"duel never stores auto approve"`: create duel with `autoApprove: true` → row `false`.
  - `"rejects a non-boolean auto approve"`: `autoApprove: "yes" as never` → `{ ok: false, error: "invalid" }`.
  - `"a host client can save auto approve"`: create a host user the way `tests/integration/audience-assign.test.ts` does, call `upsertMissionCore(host.client, { ...individual, autoApprove: true })` → ok and row `auto_approve === true` (guards against RLS/grant gaps the service-role tests can't see).

- [ ] **Step 2: Run to verify they fail**
  Run: `npm run test:int -- tests/integration/missions.test.ts -t "auto approve"`
  Expected: FAIL.

- [ ] **Step 3: Implement** the `manage.ts` changes, then the `actions.ts` / settings changes per Interfaces.

- [ ] **Step 4: Run tests + types + lint**
  Run: `npm run test:int -- tests/integration/missions.test.ts && npx tsc --noEmit && npm run lint`
  Expected: PASS, no type errors (callers of `upsertMission` that ignored a `void` result still compile).

- [ ] **Step 5: Commit**
  `git commit -am "feat(missions): save auto approve and audience with the mission; drop global auto approve"`

---

### Task 3: UI — checkbox and "Chi la riceve" in each mission card; remove the audience page

**Files:**
- Create: `src/components/host/AudiencePicker.tsx`
- Modify: `src/components/host/MissionForm.tsx`
- Modify: `src/app/host/missions/page.tsx`
- Delete: `src/app/host/missions/audience/page.tsx`, `src/components/host/AudienceCard.tsx`
- Test: `tests/unit/audience-picker.test.ts`

**Interfaces:**
- Consumes: `upsertMission` from Task 2 (returns `{ id, audienceError? }`); `audienceLabel`, `Audience` from `@/lib/missions/audience`.
- Produces:
  - `src/lib/missions/audience.ts`: `export function nextAudienceSelection(next: Audience, saved: { audience: Audience; userIds: string[] }, current: string[]): string[]` — pure rule moved out of `AudienceCard.changeAudience`: switching to `except`/`only` returns `saved.userIds` if `next === saved.audience`, else `[]`; switching to `all` returns `current` unchanged.
  - `AudiencePicker` (client, controlled): props `{ name: string; audience: Audience; selected: Set<string>; guests: { id: string; name: string }[]; savedLabel: string | null; warning: boolean; onAudienceChange(a: Audience): void; onToggle(id: string): void }`. Renders a `fieldset` with legend `Chi la riceve` (visible, small heading), radio options `Tutti` / `Tutti tranne…` / `Solo…` (radio `name` = `audience-${name}`), the saved label (red when `warning`), and the guest checkbox grid when audience ≠ `all` (`Nessun invitato ancora.` when empty). Same min-h-11 touch targets as `AudienceCard`.
  - `MissionForm` `Mission` type gains `auto_approve?: boolean; audience?: Audience; audience_user_ids?: string[]`; `guests` prop items become `{ id: string; display_name: string }` (unchanged) — map to `name` for the picker.

- [ ] **Step 1: Write failing unit test** `tests/unit/audience-picker.test.ts` for `nextAudienceSelection`:
  - saved `{only,[a,b]}`, current `[a,b]`, next `except` → `[]`
  - saved `{only,[a,b]}`, current `[]`, next `only` → `[a,b]`
  - saved `{all,[]}`, current `[c]`, next `all` → `[c]`

- [ ] **Step 2: Run to verify it fails**
  Run: `npm test -- tests/unit/audience-picker.test.ts`
  Expected: FAIL (`nextAudienceSelection` not exported).

- [ ] **Step 3: Implement** `nextAudienceSelection`, `AudiencePicker`, then `MissionForm`:
  - Checkbox `Approva automaticamente` (`name="autoApprove"`, `size-5`, in the row with "Serve la foto"/"Attiva"), rendered only when `kind !== "duel"`, `defaultChecked={mission.auto_approve ?? false}`; sent as `autoApprove`.
  - Picker rendered only when `kind !== "specific"`, state initialised from `mission.audience ?? "all"` / `mission.audience_user_ids ?? []`; sent as `audience: { audience, userIds: audience === "all" ? [] : [...selected] }`.
  - On result `audienceError` → show `Missione salvata, ma non sono riuscito a salvare chi la riceve. Riprova.` (role alert, no "Salvato"). On new-mission success reset form, recipients, audience to `all`, selection to empty.
  - Missions page: add `auto_approve, audience` to the missions select; also fetch `mission_audience` (`mission_id, user_id`) and group by mission; pass `auto_approve`, `audience`, `audience_user_ids`; extend the card `key` with `auto_approve`, `audience` and sorted ids. Remove the `Chi riceve cosa →` link. New-mission card gets `auto_approve: false, audience: "all", audience_user_ids: []`.
  - Delete the audience page and `AudienceCard`; remove `setMissionAudience` from `actions.ts` if nothing imports it (`grep -rn setMissionAudience src`).

- [ ] **Step 4: Verify**
  Run: `npm test && npx tsc --noEmit && npm run lint && npm run build`
  Expected: all pass; build has no `/host/missions/audience` route.
  Then in the browser preview (`.claude/launch.json` dev config) as host on `/host/missions`: individual card shows checkbox + picker; duel tab card shows picker but no checkbox; specific tab card shows checkbox but no picker; save "Solo…" + one guest → after refresh the card shows `Solo: <nome>`; create a new mission with checkbox on → form resets, new card shows it checked; Impostazioni no longer shows the global checkbox.

- [ ] **Step 5: Commit**
  `git add -A src tests/unit/audience-picker.test.ts && git commit -m "feat(missions): auto approve and recipients inside each mission card"`
