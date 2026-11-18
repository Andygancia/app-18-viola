# Elimina missione Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Red "Elimina" button on each existing mission row, with a confirmation popup showing usage counts and a points warning.

**Architecture:** Core functions in `src/lib/missions/delete.ts` (info + delete, preserving proof labels), thin server actions in `src/app/host/actions.ts`, a client `DeleteMissionButton` slotted next to Salva in the embedded `MissionForm`.

**Tech Stack:** Next.js 16, Supabase (host RLS `missions_host_all`, `submissions_host_update`), Vitest integration tests against local Supabase.

**Spec:** `docs/superpowers/specs/2026-11-18-elimina-missione-design.md`

## Global Constraints

- No migration. Browser checks only with `npm run dev`; never `next start`.
- Copy verbatim: "Elimina", "Eliminare la missione?", "Ricevuta {N} volte · {X} prove inviate.", "I punti già guadagnati con questa missione verranno tolti. Per tenerli, disattivala invece di eliminarla.", "L'operazione non si può annullare.", "Annulla", "Eliminazione non riuscita. Riprova.", "Elimino..." (pending label).

## Review Focus

- Proofs of a deleted mission keep `mission_title` and an `author_label` (group name for group assignments, `guestLabel(display_name, nickname)` for individuals; never overwrite an existing non-null value).
- Duel missions: deleting cascades the duel rows; must not error.
- Deleting an id that no longer exists → `{ ok: false, error: "not_found" }`, UI shows the error copy.
- The confirm popup must not submit the surrounding mission form (buttons `type="button"`, dialog not nested inside `<form>` submit flow).
- Popup "Nuova missione" must not show Elimina.

---

### Task 1: core delete + server actions

**Files:** Create `src/lib/missions/delete.ts`, `tests/integration/delete-mission.test.ts`; Modify `src/app/host/actions.ts`.

**Interfaces (produces):**
- `missionDeleteInfoCore(client: SupabaseClient, id: number): Promise<{ recipients: number; proofs: number }>` — recipients = assignments of the mission; proofs = submissions whose assignment belongs to it.
- `deleteMissionCore(client: SupabaseClient, id: number): Promise<{ ok: true } | { ok: false; error: "not_found" }>` — first copy labels onto that mission's submissions (only where null), then delete the mission row; not_found when no row deleted.
- Server actions `missionDeleteInfo(id: number)` and `deleteMission(id: number): Promise<{ ok: true } | { ok: false; error: "not_found" }>` using `requireHostForAction()`; `deleteMission` revalidates `/host/missions`, `/home`, `/host/photos`, `/host/leaderboard`, `/host/plan`.

- [ ] **Step 1: failing integration tests** (pattern: `tests/integration/missions.test.ts`, `groupAssignment()` helper, host client from `createGuest("host", { host: true })`):
  - `"info counts recipients and proofs"`: group mission with one submission → `{ recipients: >=1, proofs: 1 }` exact numbers from setup.
  - `"delete keeps proof with mission title and team label"`: after delete, mission row gone, submission still exists with `assignment_id` null, `mission_title` = mission title, `author_label` = group name.
  - `"delete returns not_found for missing id"`.
- [ ] **Step 2:** `npm run test:int -- tests/integration/delete-mission.test.ts` → FAIL.
- [ ] **Step 3:** implement; rerun → PASS. Add the two server actions.
- [ ] **Step 4:** `npx tsc --noEmit`, `npm run lint`, `npm test`; commit `feat(missions): delete mission core + actions`.

### Task 2: Elimina button + confirm popup

**Files:** Create `src/components/host/DeleteMissionButton.tsx`; Modify `src/components/host/MissionForm.tsx`, `src/components/host/MissionsTable.tsx`.

**Interfaces:** consumes Task 1 actions. `DeleteMissionButton({ id, title }: { id: number; title: string })`. `MissionForm` gets optional `extraAction?: React.ReactNode` rendered in the Salva row (Salva then extraAction, `flex gap-2`); `MissionsTable` passes `<DeleteMissionButton id title />` for each row.

- [ ] **Step 1:** button `type="button"`, red outline (`rounded-xl border border-red-300 px-4 py-2 text-red-700`). Click → open dialog (same backdrop/Esc/backdrop-click pattern as `NewMissionDialog.tsx`, rendered via a portal-free fixed overlay) and fetch `missionDeleteInfo(id)`; show "…" until counts load.
- [ ] **Step 2:** dialog content and buttons with verbatim copy; Elimina red filled (`bg-red-700 text-white`), disabled while pending; success closes; failure shows error copy.
- [ ] **Step 3:** `npx tsc --noEmit`, `npm run lint`, `npm test`; commit `feat(missions): Elimina button with confirm popup`.
