# Tabella missioni Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In /host/missions, show existing missions as a compact expandable list (Storico-style) instead of always-open forms.

**Architecture:** Pure helper `missionRowSummary` builds each collapsed row's text; new client component `MissionsTable` holds the expanded-set state and renders rows, each expanding to the existing `MissionForm` in a new `embedded` mode. The server page passes the same mission props it passes today.

**Tech Stack:** Next.js 16 (app router), React client components, Tailwind, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-18-tabella-missioni-design.md`

## Global Constraints

- No migration, no new server action, no new form fields, no Elimina.
- "Nuova missione" form and the kind tabs stay as they are.
- Italian copy: "disattivata", section heading "Missioni create", empty text "Nessuna missione.".
- Browser checks only with `npm run dev` (local Supabase). Never `next start`.

## Review Focus

- Saving a row remounts `MissionForm` (its key includes title/points/…): the row must stay open and show "Salvato" → expanded state keyed by mission id, owned by `MissionsTable`.
- Long titles must truncate on a phone-width row without pushing points/chevron off screen (`min-w-0 flex-1 truncate`, like HistoryRow).
- Empty title → row shows "Missione" (same fallback as today's header).
- Specific mission whose target guest no longer exists → row shows no name, no crash.
- Switching kind tab → new list, everything closed (key the table by kind).

---

### Task 1: `missionRowSummary` helper

**Files:**
- Create: `src/lib/missions/row-summary.ts`
- Test: `tests/unit/mission-row-summary.test.ts`

**Interfaces:**
- Produces: `missionRowSummary(m: { kind: string; title: string; points: number; active: boolean; target_user_id: string | null }, guests: { id: string; display_name: string }[]): { title: string; target: string | null; points: string; inactive: boolean }`

- [ ] **Step 1: Write the failing tests** in `tests/unit/mission-row-summary.test.ts`:
  - `"uses title and points"`: `{kind:"individual",title:"Foto",points:10,active:true,target_user_id:null}` → `{title:"Foto",target:null,points:"10 pt",inactive:false}`
  - `"falls back to Missione for empty title"`: title `"  "` → `title: "Missione"`
  - `"shows target name for specific"`: kind `"specific"`, target `"g1"`, guests `[{id:"g1",display_name:"Anna"}]` → `target: "Anna"`
  - `"missing target guest gives null"`: kind `"specific"`, target `"gX"` → `target: null`
  - `"ignores target for non-specific"`: kind `"group"`, target `"g1"` → `target: null`
  - `"marks inactive"`: `active:false` → `inactive: true`
- [ ] **Step 2:** `npx vitest run tests/unit/mission-row-summary.test.ts` → FAIL (module not found)
- [ ] **Step 3:** Implement `missionRowSummary` in `src/lib/missions/row-summary.ts` (trim title; `points` formatted as `` `${points} pt` ``).
- [ ] **Step 4:** Same command → PASS
- [ ] **Step 5:** Commit `feat(missions): row summary helper`

### Task 2: `MissionsTable` + embedded `MissionForm` + page wiring

**Files:**
- Create: `src/components/host/MissionsTable.tsx` (client)
- Create: `src/components/host/Chevron.tsx` (move `Chevron` out of `PointsAdmin.tsx` verbatim, export it; `PointsAdmin.tsx` imports it)
- Modify: `src/components/host/MissionForm.tsx` (add `embedded?: boolean`)
- Modify: `src/app/host/missions/page.tsx:78-104` (replace the `.map` of `MissionForm` with `<MissionsTable key={kind} … />`)

**Interfaces:**
- Consumes: `missionRowSummary` (Task 1); `MissionForm` props `{ mission, guests }`.
- Produces: `MissionsTable({ missions, guests }: { missions: { formKey: string; mission: Mission }[]; guests: { id: string; display_name: string }[] })`. Export the `Mission` type from `MissionForm.tsx`. Page computes `formKey` with today's key string.

- [ ] **Step 1: `MissionForm` embedded mode** — when `embedded`, the form has no border/rounded/bg/p-3 (use `flex flex-col gap-2`) and omits the `<h2>` header. Default unchanged.
- [ ] **Step 2: `MissionsTable`** — `<section className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-3">`, `<h2 className="font-semibold text-zinc-900">Missioni create</h2>`; empty → `<p className="text-sm text-zinc-600">Nessuna missione.</p>`; else `<ul className="flex flex-col divide-y divide-zinc-200">`. State `expanded: Set<number>` (mission ids). Each `<li className="py-1 text-sm text-zinc-900">` has a full-width `<button type="button" aria-expanded aria-controls>` laid out like `HistoryRow` in `PointsAdmin.tsx`: `<span className="min-w-0 flex-1 truncate">` with bold title, then target (if any) in `text-zinc-600`; then `disattivata` in `text-zinc-500` when inactive; then points `shrink-0 font-semibold`; then `<Chevron open />`. Inactive row button gets `opacity-60`. Open → `<div id=panel-… className="pb-2 pt-1"><MissionForm key={formKey} embedded mission guests /></div>`.
- [ ] **Step 3: Page** — build `missions` array (formKey + mission object exactly as today) and render `<MissionsTable key={kind} missions={…} guests={guestList} />` after the new-mission form.
- [ ] **Step 4: Checks** — `npx tsc --noEmit`, `npm run lint`, `npm test` all pass.
- [ ] **Step 5: Browser check** with `npm run dev` (logged in as local host): rows collapsed, expand/save keeps row open with "Salvato", inactive row dimmed, phone width (375px) no horizontal scroll, Specifiche shows guest names.
- [ ] **Step 6:** Commit `feat(missions): collapsible missions table`
