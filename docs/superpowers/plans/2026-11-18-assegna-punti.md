# Assegna punti Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace host pages Bonus and Malus with one page `/host/punti` ("Assegna punti"): a Bonus|Malus assign form on top and one mixed history below, contested malus flagged with a warning triangle (orange while pending, grey once decided), rows expandable.

**Architecture:** Pure helper `src/lib/points/history.ts` merges bonus and malus rows into one sorted list (unit-tested). Server page `src/app/host/punti/page.tsx` loads data (same queries as the two current pages) and renders client component `src/components/host/PointsAdmin.tsx`. Existing server actions (`awardBonus`, `revokeBonus`, `assignMalus`, `reviewMalus` via `MalusReviewButtons`) are reused unchanged. Old routes redirect.

**Tech Stack:** Next.js 16 App Router, React, Tailwind, Supabase, Vitest (node env).

**Spec:** `docs/superpowers/specs/2026-11-18-assegna-punti-design.md`

## Global Constraints
- No migrations, no server-action or guest behaviour changes.
- UI copy in Italian, exactly: nav "Assegna punti", heading "Assegna punti", toggle "Bonus" / "Malus", section "Storico", empty "Nessun bonus o malus.", bonus row title "Bonus", success "Bonus assegnato." / "Malus assegnato.", warning "Attenzione: le modifiche non aggiornano le serate già salvate.", missing types "Crea prima i malus in Info.".
- Points: bonus `+N` (green-700), malus via `formatMalusPoints` (`−N`).
- Triangle: amber-500 when `status === "contested"`; zinc-400 when `contestedAt !== null` and status is confirmed/annulled; none otherwise. `aria-label` "Contestato" / "Contestazione decisa".
- Time format: existing `it-IT` HH:MM, `timeZone: "Europe/Rome"`.

## Review Focus
- Toggling Bonus↔Malus keeps selected guests and clears the message line.
- Malus with no types: Malus toggle shows "Crea prima i malus in Info." and Assegna disabled; Bonus still works.
- Bonus and malus with identical `created_at`: stable order (tie-break covered by unit test).
- After Annulla / Confermo the row updates (server revalidates `/host` layout) and an open row stays usable; error lines still shown.
- Old bookmarks `/host/bonus`, `/host/malus` land on `/host/punti`.

---

### Task 1: History merge helper

**Files:**
- Create: `src/lib/points/history.ts`
- Test: `tests/unit/points-history.test.ts`

**Interfaces:**
- Consumes: `MalusRowData` type (move it from `src/components/host/MalusAdmin.tsx` into this file and export it; shape unchanged).
- Produces:
  - `export type BonusHistoryRow = { id: number; name: string; points: number; createdAt: string }`
  - `export type PointsHistoryItem = { kind: "bonus"; key: string; createdAt: string; row: BonusHistoryRow } | { kind: "malus"; key: string; createdAt: string; row: MalusRowData }` — `key` is `` `b${id}` `` / `` `m${id}` ``.
  - `export function mergePointsHistory(bonuses: BonusHistoryRow[], malus: MalusRowData[]): PointsHistoryItem[]` — newest first by `createdAt`; ties: malus before bonus, then higher id first.
  - `export type ContestFlag = "pending" | "decided" | null`; `export function contestFlag(r: MalusRowData): ContestFlag`.

- [ ] **Step 1: Write failing tests**: `mergePointsHistory` interleaves `[b1 21:40, b2 22:10]` and `[m1 21:50, m2 22:14]` → keys `["m2","b2","m1","b1"]`; empty inputs → `[]`; tie at same instant → malus first, and two bonuses at same instant → higher id first. `contestFlag`: `{status:"contested"}` → `"pending"`; `{status:"confirmed", contestedAt:"…"}` → `"decided"`; `{status:"annulled", contestedAt:"…"}` → `"decided"`; `{status:"active", contestedAt:null}` → `null`; `{status:"annulled", contestedAt:null}` → `null`.
- [ ] **Step 2:** `npx vitest run tests/unit/points-history.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement; update `MalusAdmin.tsx` import of `MalusRowData` (it is deleted in Task 3 anyway).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(points): merge bonus and malus history`.

### Task 2: PointsAdmin component + /host/punti page

**Files:**
- Create: `src/components/host/PointsAdmin.tsx`, `src/app/host/punti/page.tsx`

**Interfaces:**
- Consumes: Task 1 exports; `awardBonus(ids: string[], points: number)`, `revokeBonus(id: number)`, `assignMalus(ids: string[], typeId: number, note: string)` from `@/app/host/actions`; `MalusReviewButtons` from `@/components/host/guest-detail/Actions`; `useSafeTransition`; `formatMalusPoints`, `malusStatusLabel`; `MalusType`.
- Produces: `export function PointsAdmin(props: { guests: {id:string;label:string}[]; types: MalusType[]; history: PointsHistoryItem[]; warnSavedEvenings: boolean })`.

- [ ] **Step 1: Page** `src/app/host/punti/page.tsx`: union of the loaders in current `src/app/host/bonus/page.tsx` and `src/app/host/malus/page.tsx` (guests, `listBonusesCore`, `listMalusReportsCore`, `listMalusTypesCore`, phase + saved count), same row mapping as today, then `mergePointsHistory`. `<h1>` "Assegna punti", Suspense fallback "Caricamento...".
- [ ] **Step 2: Form** (top card): segmented toggle Bonus|Malus (`role="radiogroup"` or two `aria-pressed` buttons, default Bonus); shared Tutti + guest checkboxes (one `selected` state); Bonus: Punti number (1–1000, default "10"); Malus: tipo select + Nota facoltativa; one Assegna button calling the matching action; on success clear selection (and note for malus); toggling clears the message. Behaviour otherwise as in current `BonusAdmin`/`MalusAdmin`.
- [ ] **Step 3: Storico** card: list rows, each a full-width `<button aria-expanded>` with: triangle slot (fixed width so names align), guest name, title, points, time, chevron. Expanded panel — bonus: Annulla (`window.confirm("Annullare questo bonus?")` → `revokeBonus`); malus: note, "Segnalato alle HH:MM da X", status label, if `contestedAt` "Contestato alle HH:MM" + "Nota della contestazione: …", then `MalusReviewButtons` for active/contested, else status + penalty line (same text as current `MalusAdmin` Row). Expanded set kept in `useState<Set<string>>` by item key.
- [ ] **Step 4:** `npx tsc --noEmit` and `npm run lint` → clean.
- [ ] **Step 5:** Commit `feat(points): Assegna punti page`.

### Task 3: Navigation, redirects, cleanup

**Files:**
- Modify: `src/app/host/layout.tsx` (replace Bonus+Malus links with `{ href: "/host/punti", label: "Assegna punti" }`; badge `MalusContestedCount` on it), `src/app/(guest)/malus/page.tsx:54` (link → `/host/punti`)
- Replace: `src/app/host/bonus/page.tsx`, `src/app/host/malus/page.tsx` with `redirect("/host/punti")` from `next/navigation`
- Delete: `src/components/host/BonusAdmin.tsx`, `src/components/host/MalusAdmin.tsx` (after `grep -rn "BonusAdmin\|MalusAdmin" src` shows no other users)

- [ ] **Step 1:** Apply changes.
- [ ] **Step 2:** `npm test`, `npx tsc --noEmit`, `npm run lint` → all pass.
- [ ] **Step 3:** Commit `feat(points): single nav entry, redirect old pages`.

### Task 4: Browser verification (local, `npm run dev` only — never `next start`)

- [ ] Log in as local host, open `/host/punti`: assign a bonus and a malus to a test guest; both appear at the top of Storico in the right order.
- [ ] As guest contest the malus (or set status in local DB) → orange triangle + nav badge; expand → contest data + Annulla malus/Confermo; Confermo → triangle grey.
- [ ] `/host/bonus` and `/host/malus` redirect. Check phone width (375px) for no horizontal scroll. Stub `window.confirm` in the pane.
