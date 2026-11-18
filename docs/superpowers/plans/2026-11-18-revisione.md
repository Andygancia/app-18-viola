# Revisione Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the host "Prove" page into "Revisione": pending mission proofs plus contested malus in one place, one nav badge.

**Architecture:** `/host/review` keeps its URL and tabs; a new pure helper splits malus reports into open/decided contests and builds outcome text; a `ContestCard` server-renders each contest using the existing `MalusReviewButtons` (renamed labels). A single `ReviewCount` badge replaces `PendingCount` + `MalusContestedCount`.

**Tech Stack:** Next.js 16 (app router, server components), Supabase, Tailwind, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-18-revisione-design.md`

## Global Constraints

- No migration, no scoring change. Decisions go through existing `reviewMalus(id, "annul" | "confirm")` server action.
- Copy (Italian, exact): nav label `Revisione`; page title `Revisione`; section headings `Missioni da approvare`, `Contestazioni malus`; buttons for contested malus `Approva contestazione` (→ `annul`) and `Respingi contestazione` (→ `confirm`); confirm prompts `Approvare la contestazione? Il malus verrà annullato.` / `Respingere la contestazione? Il malus resta e chi ha contestato riceve una penalità.`; active (non-contested) malus button stays `Annulla` with prompt `Annullare questo malus?`.
- Assegna punti history keeps its decision buttons (same component, new labels); only its nav badge is removed.
- Admin (service-role) reads only after `requireHost()` (page) or an explicit host check (nav badge, which sits outside HostGuard).

## Review Focus

- Host-assigned malus (no reporter) contested then approved: outcome must not name a penalty recipient → `contestOutcomeText` test "approved without reporter".
- Active malus that was never contested but annulled from Assegna punti must NOT appear in Già revisionate contests → `contestQueues` test "ignores never-contested".
- Empty state: no proofs and no contests → each section shows its own empty line, page doesn't look broken (Task 3 manual check).
- Badge with zero of both → no badge; with only contests → badge shows contest count (Task 4 manual check).
- Non-host session hitting the nav → badge never triggers admin read (Task 4: host check before admin query).

---

### Task 1: Contest helper

**Files:**
- Create: `src/lib/malus/contests.ts`
- Test: `tests/unit/malus-contests.test.ts`

**Interfaces:**
- Consumes: `MalusReportRow` from `src/lib/malus/manage.ts`; `formatMalusPoints` from `src/lib/malus/notice.ts`; `guestLabel` from `src/lib/profile/label.ts`.
- Produces:
  - `contestQueues(rows: MalusReportRow[]): { open: MalusReportRow[]; decided: MalusReportRow[] }` — open = status `contested`, oldest `contested_at` first; decided = `contested_at !== null` and status `annulled|confirmed`, newest `reviewed_at` first, at most 50.
  - `contestOutcomeText(r: MalusReportRow): string` — annulled with reporter: `Contestazione approvata · penalità −N a <reporter label>`; annulled without reporter: `Contestazione approvata`; confirmed: `Contestazione respinta · penalità −N a <target label>`.

- [ ] **Step 1: Write failing tests** — build rows with a factory like `tests/unit/points-history.test.ts`. Cases: open ordering by contested_at; decided ordering by reviewed_at desc; "ignores never-contested" (annulled, contested_at null → in neither list); active rows in neither; decided capped at 50; the three outcome strings exactly as above (use nickname to check `guestLabel` is applied; "approved without reporter").
- [ ] **Step 2:** `npx vitest run tests/unit/malus-contests.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement both functions.
- [ ] **Step 4:** Re-run → PASS.
- [ ] **Step 5:** Commit `feat(review): contest queues helper`.

### Task 2: Rename contested-malus buttons

**Files:**
- Modify: `src/components/host/guest-detail/Actions.tsx:105-140` (`MalusReviewButtons`)

- [ ] **Step 1:** Contested: buttons `Approva contestazione` (annul) and `Respingi contestazione` (confirm) with the Global Constraints prompts. Active: unchanged `Annulla` / `Annullare questo malus?`. Update the doc comment.
- [ ] **Step 2:** `npx vitest run` and `npx tsc --noEmit` → pass.
- [ ] **Step 3:** Commit `feat(malus): contest button labels`.

### Task 3: Revisione page

**Files:**
- Create: `src/components/host/ContestCard.tsx`
- Modify: `src/app/host/review/page.tsx`, `src/app/host/phases/page.tsx:164` (link text `Revisione`)

**Interfaces:**
- Consumes: `listMalusReportsCore(admin)`, `createAdminClient()`, Task 1 helpers, `MalusReviewButtons`, `malusStatusLabel`, `formatMalusPoints`.
- Produces: `ContestCard({ row, decided }: { row: MalusReportRow; decided: boolean })`.

- [ ] **Step 1:** `ContestCard`: same card style as proofs (`rounded-xl border border-zinc-200 bg-white p-3`). Shows `<title> · −N punti`, `A: <target>` and `Segnalato da: <reporter or "Host">`, malus note, `Contestato alle HH:MM` (Europe/Rome, reuse the time format used in PointsAdmin), `Nota della contestazione: …` when present. Open → `MalusReviewButtons status="contested"`; decided → `contestOutcomeText(row)`.
- [ ] **Step 2:** Page: title `Revisione`; tabs unchanged. Load proofs (existing query) and `listMalusReportsCore(createAdminClient())` in parallel after `requireHost()`. Render `<h2>Missioni da approvare</h2>` (proof list, existing empty text) then `<h2>Contestazioni malus</h2>` with `open` (tab Da revisionare) or `decided` (tab Già revisionate); empty texts `Nessuna contestazione da decidere.` / `Nessuna contestazione decisa.`. On Già revisionate heading text is `Missioni` instead of `Missioni da approvare`.
- [ ] **Step 3:** `npx tsc --noEmit`, `npm run lint` → clean.
- [ ] **Step 4:** Commit `feat(review): Revisione page with contested malus`.

### Task 4: Nav label and single badge

**Files:**
- Create: `src/components/host/ReviewCount.tsx`
- Delete: `src/components/host/PendingCount.tsx`, `src/components/host/MalusContestedCount.tsx`
- Modify: `src/app/host/layout.tsx`, comment in `tests/integration/keep-proofs.test.ts:163` (`ReviewCount`)

- [ ] **Step 1:** `ReviewCount()`: `await connection()`; host check exactly as in `MalusContestedCount`; then in parallel pending proofs count (same filter as `PendingCount`, incl. `.not("assignment_id","is",null)`) and contested malus count (admin); render sum with `aria-label={`${n} da revisionare`}` and the existing red badge classes; `null` when 0.
- [ ] **Step 2:** Layout: label `Revisione` for `/host/review` with `ReviewCount`; remove the `/host/punti` badge. Delete the two old components.
- [ ] **Step 3:** `npx tsc --noEmit`, `npm run lint`, `npx vitest run` → pass.
- [ ] **Step 4:** Commit `feat(host): Revisione nav with single badge`.

### Task 5: Browser check

- [ ] With local dev (`npm run dev`, never `next start`) and local test data: create one pending proof and one contested malus (guest contests via `contest_malus`), check badge = 2, both sections, approve contest → moves to Già revisionate with outcome text, Assegna punti still shows buttons with new labels and has no badge. Stub `window.confirm` in the browser pane.
