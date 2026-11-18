# Nuova missione popup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the always-visible "Nuova missione" form on /host/missions with a + button in the "Missioni create" header that opens a popup containing the form.

**Architecture:** Pure helper for the popup title; new client `NewMissionDialog` (+ button + dialog, modelled on the add dialog in `src/components/host/GuestAdmin.tsx`) wrapping `MissionForm` with new optional callbacks; `MissionsTable` gets a header slot.

**Tech Stack:** Next.js 16, React client components, Tailwind, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-18-nuova-missione-popup-design.md`

## Global Constraints

- No migration, no new server action, no new form fields.
- Copy verbatim: "Nuova missione individuale", "Nuova missione specifica", "Nuova missione di gruppo", "Nuovo duello", "Annulla", "Missione creata, ma chi la riceve non è stato salvato: sistemalo nella sua riga in tabella."
- Browser checks only with `npm run dev`. Never `next start`.

## Review Focus

- Popup taller than a phone screen (duel/group form with audience picker) must scroll inside, Salva reachable at 375×812.
- Full success closes the popup; audienceError on create keeps it open showing the new copy; thrown error keeps it open with "Salvataggio non riuscito: controlla i campi".
- Esc and backdrop click close it; clicks inside the form do not.
- Switching kind tab while closed → next popup uses the new kind (form keyed by kind, fresh on each open).
- Existing-row editing in the table is unchanged (no Annulla button there, no close behaviour).

---

### Task 1: popup for new missions

**Files:**
- Create: `src/lib/missions/new-title.ts`, `tests/unit/new-mission-title.test.ts`
- Create: `src/components/host/NewMissionDialog.tsx`
- Modify: `src/components/host/MissionForm.tsx`, `src/components/host/MissionsTable.tsx`, `src/app/host/missions/page.tsx`

**Interfaces:**
- `newMissionTitle(kind: "individual" | "specific" | "group" | "duel"): string`
- `MissionForm` new optional props: `onCreated?: () => void` (called only when the mission was new AND saved fully, i.e. no audienceError), `onCancel?: () => void` (when given, render an "Annulla" button beside Salva, same style as Annulla in GuestAdmin's dialog, disabled while pending).
- `MissionsTable` new optional prop `headerAction?: React.ReactNode`, rendered at the right of the "Missioni create" heading (`flex items-center justify-between`).
- `NewMissionDialog({ kind, guests }: { kind: Kind; guests: { id: string; display_name: string }[] })`.

- [ ] **Step 1: failing test** `tests/unit/new-mission-title.test.ts`: each kind maps to its copy above (4 assertions).
- [ ] **Step 2:** `npx vitest run --configLoader runner tests/unit/new-mission-title.test.ts` → FAIL.
- [ ] **Step 3:** implement `newMissionTitle`; rerun → PASS.
- [ ] **Step 4: MissionForm** — add `onCreated`, `onCancel`; replace the `savedAsNew` audienceError copy with the new verbatim text.
- [ ] **Step 5: NewMissionDialog** — + button (same classes and `aria-label` = title as GuestAdmin's +). Dialog: `role="dialog" aria-modal aria-label`, backdrop `fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4`, Esc + backdrop close. Inner panel `w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl bg-white p-4` with `<h2 className="text-lg font-bold">` title, then `<MissionForm embedded mission={empty new mission for kind, same defaults as page today} guests onCreated={close} onCancel={close} />`. Form remounts on each open (it is only rendered while open).
- [ ] **Step 6: page + table** — remove the fixed new-mission `MissionForm` from page; pass `headerAction={<NewMissionDialog kind={kind} guests={guestList} />}` to `MissionsTable`.
- [ ] **Step 7:** `npx tsc --noEmit`, `npm run lint`, `npm test` pass. Commit `feat(missions): new mission via + popup`.
