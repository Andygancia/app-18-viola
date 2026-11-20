# Host VV18 passo 2 (pagine interne) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle every inner `/host/*` page and `src/components/host/**` component to dark VV18 using shared `hv-*` classes, then remove the white panel.

**Architecture:** Component classes `hv-*` in `@layer components` of `src/app/globals.css` (same pattern as existing `vv-*`). Pages converted in section batches; a unit guard test forbids light classes. Presentation only.

**Tech Stack:** Next.js 16, Tailwind 4 (`--vv-*` tokens, `bg-vv-card`, `text-vv-text2`, `text-vv-ko`…), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-20-host-pagine-interne-vv18-design.md`

## Global Constraints

- Presentation only: no change to behaviour, copy, flows, confirmations, server actions, data.
- No emoji; only colour/opacity transitions ≤150 ms; no new dependencies.
- Projector (`/host/leaderboard?proiettore=1`, the `fixed inset-0 z-50` overlay in `src/app/host/leaderboard/page.tsx`) unchanged.
- Print: QR page prints black on white (`print:` variants); menu stays `print:hidden`.
- Readability: body text `--vv-text` on `--vv-card`; secondary `text-vv-text2`; states ok/warn/ko via `--vv-ok`/`--vv-warn`/`--vv-ko`.
- Use the `hv-*` classes from Task 1 (do not invent per-page colour schemes). Mapping: `bg-white`/`border-zinc-200` box → `hv-card`; `bg-zinc-50/100` → `hv-card-inner`; `text-zinc-900` → remove (inherits); `text-zinc-500/600/700` → `text-vv-text2`; `bg-zinc-900 text-white` button → `hv-btn`; `border-zinc-300` button → `hv-btn-quiet`; red → `hv-btn-danger`/`text-vv-ko`; green → ok; amber → warn; inputs → `hv-input`; tables → `hv-table`; pills → `hv-badge-*`; banners → `hv-note-*`; modals → `hv-dialog` + `hv-backdrop`.

## Review Focus

- Light leftovers (zinc/white/black, red-/green-/amber-/blue- Tailwind palette) in host files → guard test fails (Task 1 test, tightened each task).
- Native controls (select dropdowns, date/time inputs, checkboxes) unreadable on dark → `color-scheme: dark` + `hv-input`/`hv-check` (checked in browser).
- QR print preview → white page, black text, no dark backgrounds (Task 6 browser check).
- Disabled buttons / error text contrast still visible (`:disabled` opacity, `text-vv-ko`).
- Projector still identical (Task 6 browser check).

---

### Task 1: `hv-*` classes, guard test, small shared components

**Files:**
- Modify: `src/app/globals.css` (add `hv-*` classes listed in spec §Pezzi condivisi)
- Create: `tests/unit/host-no-light-classes.test.ts`
- Modify: `src/components/host/ToggleButton.tsx`, `PhaseActions.tsx`, `PrintButton.tsx`, `Chevron.tsx`, `ClickableRow.tsx`, `ReviewButtons.tsx`, `ContestCard.tsx`

**Interfaces:**
- Produces: classes `hv-page-title hv-section-title hv-card hv-card-inner hv-btn hv-btn-quiet hv-btn-danger hv-btn-sm hv-link hv-input hv-label hv-check hv-table hv-badge hv-badge-ok hv-badge-warn hv-badge-ko hv-badge-muted hv-badge-accent hv-note-warn hv-note-ko hv-note-ok hv-note-info hv-dialog hv-backdrop hv-seg` (segmented selector: container + `[aria-pressed=true]`/`[data-active=true]` child violet).
- Produces: `tests/unit/host-no-light-classes.test.ts` exporting nothing; it reads every `.tsx` under `src/app/host` and `src/components/host`, strips tokens prefixed with `print:`, and matches `/\b(?:bg|text|border|ring|divide|outline|accent|from|to)-(?:zinc|gray|neutral|slate|stone|red|green|amber|yellow|blue|white|black)(?:-\d{2,3})?(?:\/\d+)?\b/`. Constant `PENDING: string[]` lists files not yet converted (relative paths); the test asserts (1) files NOT in PENDING have zero matches, (2) every PENDING path exists. Exception: `src/app/host/leaderboard/page.tsx` projector block may keep its current classes — exclude that file from check (1) but list it in a separate `EXEMPT` constant with a comment.

- [ ] **Step 1:** Write the guard test with PENDING = every host `.tsx` that currently matches, except the seven components of this task. Run `npm test -- host-no-light-classes` → FAIL (the seven still match).
- [ ] **Step 2:** Add `hv-*` classes to globals.css (`color-scheme: dark` on `hv-input`; `accent-color: var(--vv-violet)` on `hv-check`; focus-visible lilac outline on buttons/inputs; disabled opacity .5).
- [ ] **Step 3:** Convert the seven components. Run test → PASS. Lint, tsc, full `npm test`.
- [ ] **Step 4:** Commit `style(host): hv-* VV18 classes and shared controls`.

### Task 2: Fasi, QR, Impostazioni, Info

**Files:** `src/app/host/phases/page.tsx`, `qr/page.tsx`, `settings/page.tsx`, `info/page.tsx`; `src/components/host/SettingsForm.tsx`, `ResetEvening.tsx`, `InfoSectionForm.tsx`, `WelcomeTextForm.tsx`, `BonusPointsTextForm.tsx`, `MalusTypesAdmin.tsx`.
- QR: page dark on screen; the QR code itself sits in a white rounded box (dedicated `hv-qr` class in globals.css with white background, so scanners keep a quiet zone). In print: `print:bg-white print:text-black`, no dark backgrounds.
- [ ] Remove these files from PENDING; run guard → FAIL; convert; guard PASS; lint, tsc, `npm test`; commit `style(host): VV18 Fasi, QR, Impostazioni, Info`.

### Task 3: Invitati + scheda invitato

**Files:** `src/app/host/guests/page.tsx`, `guests/[id]/page.tsx`; `src/components/host/GuestAdmin.tsx`, `ShuttleAdmin.tsx`, `guest-detail/Actions.tsx`, `guest-detail/Section.tsx`, `guest-detail/Sections.tsx`, `guest-detail/PhotoGrid.tsx`.
- [ ] Same cycle (PENDING → FAIL → convert → PASS → checks); commit `style(host): VV18 Invitati`.

### Task 4: Missioni + Piano

**Files:** `src/app/host/missions/page.tsx`, `plan/page.tsx`; `src/components/host/MissionsTable.tsx`, `MissionForm.tsx`, `NewMissionDialog.tsx`, `DeleteMissionButton.tsx`, `CommandField.tsx`, `AudiencePicker.tsx`, `PlanAdmin.tsx`.
- CommandField: overlay highlight must stay aligned with the textarea text (same font/size/padding as `hv-input`); highlight colour lilac/violet tint.
- [ ] Same cycle; commit `style(host): VV18 Missioni e Piano`.

### Task 5: Revisione, Assegna punti, Classifica, Foto, Canzoni, Serate

**Files:** `src/app/host/review/page.tsx`, `punti/page.tsx`, `leaderboard/page.tsx` (non-projector part only), `photos/page.tsx`, `songs/page.tsx`, `evenings/page.tsx`, `evenings/[id]/page.tsx`, plus `bonus/`, `malus/`, `waves/` pages if they render anything; `src/components/host/PointsAdmin.tsx`, `PhotoGallery.tsx`, `EveningAdmin.tsx`, `src/components/LeaderboardView.tsx` only if used by host (check; if shared with guests, leave it and note).
- [ ] Same cycle; at the end PENDING is `[]`; commit `style(host): VV18 Revisione, Punti, Classifica, Foto, Canzoni, Serate`.

### Task 6: Remove white panel + final checks

**Files:** `src/components/host/shell/HostContent.tsx`, `src/app/host/layout.tsx` if needed.
- `HostContent`: no panel; same container as dashboard (`flex flex-col gap-4`), projector unchanged, print `print:bg-white print:text-black`.
- [ ] Remove panel; guard test PASS with PENDING `[]`; lint, tsc, `npm test`, `npm run build`; commit `style(host): drop light panel`.
- [ ] Browser check (controller): each menu section at 1440 and 375, a dialog (Nuova missione), selects/date inputs readable, QR print preview white (emulate print media), projector unchanged, no console errors.
