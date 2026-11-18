# Prova testuale Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the host mark a mission as needing a written proof, and let the guest send that text as the mission's proof.

**Architecture:** New boolean `missions.requires_text` next to `requires_photo` (never both true). The text goes into the existing `submissions.note` column (≤ 500 chars, already shown in host Revisione). Server-side validation in `createSubmissionCore`; guest UI in `ProofAction`.

**Tech Stack:** Next.js 16, React, Supabase (Postgres + RLS), Vitest (unit + integration against local Supabase).

**Spec:** `docs/superpowers/specs/2026-11-18-prova-testo-design.md`

## Global Constraints

- Migration file: `supabase/migrations/0034_requires_text.sql`; column `requires_text boolean not null default false`; check constraint `missions_one_proof_kind` = `not (requires_photo and requires_text)`.
- Text proof stored in `submissions.note`; max 500 characters after trim; empty/whitespace-only rejected.
- UI copy (Italian, exact): host checkbox "Serve un testo"; guest detail "Prova richiesta: un testo"; alarm "Prova: testo"; textarea placeholder "Scrivi la tua prova"; button "INVIA PROVA".
- Existing photo and no-proof flows must behave exactly as today.
- Integration tests need local Supabase running (`supabase start`, then `npm run db:reset` after adding the migration).

## Review Focus

1. Whitespace-only text ("   ") on a text mission → server returns `{ ok: false, error: "unknown" }`, nothing stored. (Task 2 test)
2. 501-char text → rejected by server, not truncated. (Task 2 test)
3. Text mission sent with a `photoPath` → rejected. (Task 2 test)
4. Host saves a mission with both "Serve la foto" and "Serve un testo" → `invalid`; DB also refuses a direct update setting both. (Task 1 tests)
5. Existing missions after migration have `requires_text = false` and keep their photo/no-photo flow. (Task 1 test)

---

### Task 1: Schema + host mission save

**Files:**
- Create: `supabase/migrations/0034_requires_text.sql`
- Modify: `src/lib/missions/manage.ts` (`MissionInput`, validation, `row`)
- Test: `tests/integration/missions.test.ts` (in `describe("host mission management")`)

**Interfaces:**
- Produces: `MissionInput.requiresText?: boolean` (omitted ⇒ `false`); DB column `missions.requires_text`.

- [ ] **Step 1: Write the migration** (comment in Italian like the others): add column + named check constraint from Global Constraints.
- [ ] **Step 2: Apply locally:** `npm run db:reset` → succeeds.
- [ ] **Step 3: Write failing tests**
  - `it("saves requires_text and rejects photo+text together")`: `upsertMissionCore(admin, { ...base, requiresPhoto: false, requiresText: true })` → `ok: true` and the row has `requires_text: true, requires_photo: false`; `{ ...base, requiresPhoto: true, requiresText: true }` → `{ ok: false, error: "invalid" }`.
  - `it("db refuses a mission with both proof kinds")`: `admin.from("missions").update({ requires_photo: true, requires_text: true }).eq("id", id)` → `error` not null.
  - `it("missions default to requires_text false")`: a mission created without `requiresText` has `requires_text: false`.
- [ ] **Step 4: Run:** `npm run test:int -- tests/integration/missions.test.ts -t "requires_text|proof kinds"` → FAIL.
- [ ] **Step 5: Implement** in `upsertMissionCore`: `invalid` if `requiresText` is defined and not boolean, or if `requiresPhoto && requiresText`; write `requires_text: input.requiresText ?? false` in `row`.
- [ ] **Step 6: Run** same command → PASS; then full `npm run test:int -- tests/integration/missions.test.ts` → PASS.
- [ ] **Step 7: Commit** `feat(db): requires_text on missions (0034)`.

### Task 2: Text proof validation on submit + load

**Files:**
- Create: `src/lib/missions/text-proof.ts`
- Modify: `src/lib/missions/submit.ts`, `src/lib/missions/load.ts`
- Test: `tests/unit/text-proof.test.ts`, `tests/integration/missions.test.ts` (in `describe("submissions")`), `tests/integration/load-missions.test.ts`

**Interfaces:**
- Produces: `export const TEXT_PROOF_MAX = 500;` and `export function normalizeTextProof(raw: string | null | undefined): string | null` — trimmed text if 1..500 chars, else `null`. `MissionCard.requiresText: boolean` in `load.ts`.

- [ ] **Step 1: Unit tests** `tests/unit/text-proof.test.ts`: `normalizeTextProof("  ciao ")` → `"ciao"`; `"   "`, `""`, `null`, `undefined` → `null`; `"a".repeat(500)` → same string; `"a".repeat(501)` → `null`.
- [ ] **Step 2: Integration test** `it("text mission requires a non-empty note and no photo")` (set the group mission to `requires_photo: false, requires_text: true` via `admin`): `note: "   "` → `{ ok:false, error:"unknown" }`; `note: "a".repeat(501)` → `unknown`; `photoPath: "<uid>/<id>.jpg"` with a valid note → `unknown`; `photoPath: null, note: "  Giulia  "` → `{ ok:true, status:"pending" }` and the stored row has `note: "Giulia"`, `photo_path: null`.
- [ ] **Step 3: Integration test** in `load-missions.test.ts`: a mission with `requires_text: true` loads with `requiresText: true`; others `false`.
- [ ] **Step 4: Run** `npm test -- tests/unit/text-proof.test.ts` and `npm run test:int -- tests/integration/missions.test.ts tests/integration/load-missions.test.ts` → FAIL.
- [ ] **Step 5: Implement** `text-proof.ts`; in `createSubmissionCore` select `requires_text` too and, when true, require `input.photoPath === null` and `normalizeTextProof(input.note) !== null` (else `unknown`), storing the normalized text. Photo / no-proof branches unchanged. In `load.ts` select and map `requires_text` → `requiresText`.
- [ ] **Step 6: Run** same commands → PASS. `npx tsc --noEmit` → no errors.
- [ ] **Step 7: Commit** `feat(missions): validate text proofs on submit`.

### Task 3: Host form checkbox

**Files:**
- Modify: `src/components/host/MissionForm.tsx` (type `requires_text`, checkbox, `onSubmit` input), `src/components/host/NewMissionDialog.tsx` (default `requires_text: false`), `src/app/host/missions/page.tsx` (select + map `requires_text`)

**Interfaces:**
- Consumes: `MissionInput.requiresText` (Task 1).

- [ ] **Step 1: Implement** checkbox `name="requiresText"` labelled "Serve un testo" right after "Serve la foto"; checking either one unchecks the other (both may be unchecked). `onSubmit` sends `requiresText: fd.get("requiresText") === "on"`.
- [ ] **Step 2: Verify** `npx tsc --noEmit` and `npm run lint` → clean.
- [ ] **Step 3: Verify in browser** (`npm run dev`, host login, /host/missions): check "Serve un testo" → "Serve la foto" unchecks; save; reload shows the saved state.
- [ ] **Step 4: Commit** `feat(host): "Serve un testo" mission option`.

### Task 4: Guest text proof UI

**Files:**
- Modify: `src/components/vv/ProofAction.tsx`, `src/components/vv/MissionDetail.tsx`, `src/components/vv/MissionAlarm.tsx`

**Interfaces:**
- Consumes: `MissionCard.requiresText`, `normalizeTextProof`, `TEXT_PROOF_MAX` (Task 2); `createSubmission({ assignmentId, photoPath: null, note })` (existing action).
- Produces: `ProofActionProps.requiresText: boolean`.

- [ ] **Step 1: Implement** in `ProofAction`, when `requiresText`: a `<textarea>` (placeholder "Scrivi la tua prova", `maxLength={TEXT_PROOF_MAX}`, counter `n/500`, `data-testid="proof-text"`) styled like `ConfirmBox` (`border-vv-violet/35 bg-vv-card2`), and an "INVIA PROVA" `vv-btn` disabled while `normalizeTextProof(text) === null` or sending. Sending reuses the `sendWithoutPhoto` path (same busy guard, `ProofSuccess`, final/inline errors) passing `note: text`; the text stays in the box after a failure.
- [ ] **Step 2: Labels:** `MissionDetail` → "Prova richiesta: un testo" when `requiresText`; pass `requiresText` to `ProofAction`. `MissionAlarm` → "Prova: testo" when `requiresText`.
- [ ] **Step 3: Verify** `npx tsc --noEmit`, `npm run lint`, `npm test` → clean/PASS.
- [ ] **Step 4: Verify in browser:** guest opens a text mission → button disabled when empty or spaces only; send "prova" → success animation → Home; host /host/review shows "prova".
- [ ] **Step 5: Commit** `feat(guest): send a text as mission proof`.
