# Tutorial al primo accesso — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A mandatory, Apple-setup-style full-screen tutorial on first access for guests (welcome, profile, rules, malus, illustrated tour, notifications) and a short skippable one for Accesso accounts, replayable later.

**Architecture:** One client component `TutorialFlow` drives a list of step ids (pure logic in `src/lib/tutorial/`), rendering each step from data loaded once on the server, so stepping needs no network. A new `profiles.tutorial_done_at` gates the guest layout and the `/accesso` pages; a standalone `/tutorial` route serves replay (guests, access) and host preview. Figures are drawn in JSX in VV18 style.

**Tech Stack:** Next.js 16 (App Router, server actions, `"use cache: private"`), React 19, Supabase (Postgres migrations, RLS, column grants), Tailwind 4 (`vv-*` tokens), Vitest (unit = node env, pure logic only; integration = local Supabase).

**Spec:** `docs/superpowers/specs/2026-11-19-tutorial-primo-accesso-design.md`

## Global Constraints

- All UI copy in Italian; tone of the evening; tour screens ≤ ~2 lines each + figure.
- Guests: no "Salta" on first run. Accesso: "Salta" on every step (top right), which marks the tutorial done and goes to `/accesso`.
- Hosts are never gated.
- First run marks done when the guest **arrives** on the notifications step ("Resta collegato"), not at the end.
- Replay mode (Settings "Rivedi tutorial", `/accesso` "Rivedi tutorial", host "Anteprima tutorial") shows an X to close at any time and never writes `tutorial_done_at`, `rules_accepted_at` or the profile (profile step read-only + "Continua").
- localStorage key `vv18-tutorial-step`; every read/write in try/catch; resume only when the app reopens online (no service-worker work).
- Figures: JSX/SVG only, no image downloads; respect Animazioni ridotte / `prefers-reduced-motion` (existing `src/lib/vv/motion` helpers / `motion-safe:` classes).
- Local checks only with `npm run dev` (never `next start`: it loads production env). Integration tests wipe the local DB.
- No publishing in this plan: production migration + push happen afterwards with the user's explicit OK (procedure: migration 0035 to prod first, then `git push origin main`).
- Default welcome text (when `welcome_text` is empty), exact copy:
  title "Benvenuto a VV18", body "Stasera si gioca. Questa app ti accompagna per tutta la festa: missioni, punti, sorprese. Prenditi un minuto sulla navetta per scoprire come funziona."
  Accesso title variant: "Benvenuto, staff".

## Review Focus

1. **Network drops mid-tutorial** (profile save, accept rules, mark done): the step stays put, an error with "Riprova" appears, nothing is lost. → Task 4 implementation via `useSafeTransition`; Task 7 browser check 9 (dev server stopped/offline in DevTools while on "profilo" and "notifiche": error + Riprova, step kept).
2. **App closed and reopened mid-way (online)**: resumes on the saved step; but a saved step past "profilo" with no nickname resumes on "profilo". → Task 2 `resumeStep` tests.
3. **Guest who already has a nickname** (rehearsal phones): sees the tutorial; profile step prefilled, "Continua" works without editing. → Task 2 `canAdvance` test + Task 7 browser check.
4. **Finishing must not flash the shell early**: marking done at step 6 must not re-render the layout out from under the flow; only "Inizia" refreshes. → Task 3 (no revalidate in `completeTutorial`), Task 7 browser check.
5. **Empty content**: no rules sections and/or empty malus catalog render a sensible step (explanation only), never a blank screen. → Task 4 browser check with empty local data.

---

### Task 1: Migration 0035 (columns + grants)

**Files:**
- Create: `supabase/migrations/0035_tutorial.sql`
- Test: `tests/integration/tutorial-sql.test.ts`

**Interfaces:**
- Produces: `profiles.tutorial_done_at timestamptz null` (authenticated may `select` it and `update` it on their own row via existing `profiles_update_own` policy); `event_settings.welcome_text text not null default ''` with `check (char_length(welcome_text) <= 4000)`, readable by guests, writable only by hosts (same as `bonus_points_text`, 0031).

- [ ] **Step 1: Write failing tests** in `tests/integration/tutorial-sql.test.ts` (pattern: `bonus-points-text.test.ts`, `beforeEach(resetDb)`):
  - `"guest reads own tutorial_done_at, null by default"` → `select("tutorial_done_at")` on own row: no error, value `null`.
  - `"guest sets own tutorial_done_at"` → update own row with ISO time; admin read is not null.
  - `"guest cannot set another guest's tutorial_done_at"` → Anna updates Luca's row; admin read for Luca stays `null`.
  - `"access user sets own tutorial_done_at"` (`createGuest("Porta", { role: "access" })`).
  - `"guest reads welcome_text, default ''"`; `"guest cannot update welcome_text"` (stays `''`); `"reset_evening keeps welcome_text"` (`resetEveningCore(admin)`).
- [ ] **Step 2: Run** `npm run test:int -- tests/integration/tutorial-sql.test.ts` → FAIL (column does not exist).
- [ ] **Step 3: Write `0035_tutorial.sql`**: add both columns; `grant select (tutorial_done_at) on public.profiles to authenticated;` `grant update (tutorial_done_at) on public.profiles to authenticated;` (column grants add to 0014's list). Comment in Italian like 0031. Apply locally: `npx supabase migration up` (or `npm run db:reset` if needed, then recreate the local host with `npm run create-host`).
- [ ] **Step 4: Run** the test file → PASS; then full `npm run test:int` → PASS.
- [ ] **Step 5: Commit** `feat(db): tutorial_done_at and welcome_text (0035)`.

### Task 2: Pure tutorial logic

**Files:**
- Create: `src/lib/tutorial/steps.ts`
- Test: `tests/unit/tutorial-steps.test.ts`

**Interfaces:**
- Produces:
  - `type TutorialPath = "guest" | "access"`
  - `type StepId = "benvenuto" | "profilo" | "regole" | "malus" | "tour-home" | "tour-allarme" | "tour-missioni" | "tour-malus" | "tour-classifica" | "tour-punti" | "tour-impostazioni" | "tour-swipe" | "notifiche" | "fine" | "acc-qr" | "acc-presenti" | "acc-navetta"`
  - `stepsFor(path: TutorialPath): StepId[]` — guest: benvenuto, profilo, regole, malus, the 8 tour-* in that order, notifiche, fine. access: benvenuto, acc-qr, acc-presenti, acc-navetta, fine.
  - `resumeStep(path: TutorialPath, saved: string | null, hasNickname: boolean): number` — index of `saved` in `stepsFor(path)`, 0 if unknown/null; for guest, if result > index of "profilo" and `!hasNickname`, return index of "profilo".
  - `marksDoneOnArrival(path: TutorialPath, id: StepId): boolean` — guest: `id === "notifiche"`; access: `id === "fine"`.
  - `swipeAllowed(id: StepId): boolean` — false for "profilo" and "regole" (they need an action), true otherwise.
  - `readSavedStep(): string | null` / `saveStep(id: StepId): void` / `clearSavedStep(): void` — localStorage key `vv18-tutorial-step`, never throw.
  - `DEFAULT_WELCOME = { title: "Benvenuto a VV18", accessTitle: "Benvenuto, staff", body: "<exact copy from Global Constraints>" }`

- [ ] **Step 1: Write failing tests**: `stepsFor("guest")` length 14, first "benvenuto", last "fine", index 12 is "notifiche"; `stepsFor("access")` equals `["benvenuto","acc-qr","acc-presenti","acc-navetta","fine"]`; `resumeStep("guest","tour-missioni",true) === 6`; `resumeStep("guest","tour-missioni",false) === 1`; `resumeStep("guest","bogus",true) === 0`; `resumeStep("access","acc-presenti",false) === 2`; `marksDoneOnArrival("guest","notifiche")` true, `("guest","fine")` false, `("access","fine")` true; `swipeAllowed("profilo")` false; `readSavedStep()` returns null when `localStorage` is undefined (node env) without throwing.
- [ ] **Step 2: Run** `npm test -- tests/unit/tutorial-steps.test.ts` → FAIL.
- [ ] **Step 3: Implement** `src/lib/tutorial/steps.ts`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(tutorial): step list and resume logic`.

### Task 3: Server side — actions, data loader, welcome text in Host · Info

**Files:**
- Create: `src/lib/tutorial/complete.ts`, `src/lib/tutorial/load.ts`, `src/app/tutorial/actions.ts`, `src/components/host/WelcomeTextForm.tsx`
- Modify: `src/lib/guest/request-data.ts` (add `tutorial_done_at` to `loadMyProfile` select and `MyProfile`), `src/app/host/actions.ts` (add `updateWelcomeText`), `src/app/host/info/page.tsx` (card "Testo di benvenuto" + link "Anteprima tutorial" → `/tutorial`)
- Test: `tests/integration/tutorial.test.ts`

**Interfaces:**
- Produces:
  - `completeTutorialCore(supabase: SupabaseClient, userId: string): Promise<{ ok: boolean }>` — sets `tutorial_done_at = now()` only if null (keeps first time).
  - Server actions in `src/app/tutorial/actions.ts`: `completeTutorial(): Promise<{ ok: boolean }>` (calls core, **no revalidate**); `finishTutorial(): Promise<void>` (`revalidatePath("/", "layout")`, no DB write) — called by "Inizia"/"Salta" right before `router.replace`.
  - `updateWelcomeText(text: string): Promise<void>` — host only, trimmed, max 4000, mirrors `updateBonusPointsText`.
  - `loadTutorialData(supabase): Promise<TutorialData>` with `type TutorialData = { welcome: { title: string; body: string }; sections: InfoSection[]; malusTypes: MalusType[] }` — welcome falls back to `DEFAULT_WELCOME` when `welcome_text` is blank (title stays default; host text replaces only the body). Reuse `getInfoSections` / `getMalusTypes` queries rather than duplicating them.
  - `MyProfile.tutorial_done_at: string | null`.

- [ ] **Step 1: Failing tests** in `tests/integration/tutorial.test.ts`: `"completeTutorialCore sets tutorial_done_at"`; `"completeTutorialCore keeps the first timestamp"` (call twice, value unchanged); `"loadTutorialData uses default welcome when blank"` (body equals `DEFAULT_WELCOME.body`); `"loadTutorialData uses host welcome text"` (admin sets `welcome_text = "Ciao!"` → body `"Ciao!"`).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** core, loader, actions, `updateWelcomeText`, `WelcomeTextForm` (copy `BonusPointsTextForm` behaviour; label "Testo di benvenuto", help "Lo leggono gli invitati e lo staff all'inizio del tutorial. Se lo lasci vuoto compare un testo predefinito."), Info page card + "Anteprima tutorial" link.
- [ ] **Step 4: Run** test file + `npm test` + `npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `feat(tutorial): complete action, data loader, welcome text in Info`.

### Task 4: `TutorialFlow` shell and content steps (guest)

**Files:**
- Create: `src/components/tutorial/TutorialFlow.tsx`, `src/components/tutorial/steps/WelcomeStep.tsx`, `RulesStep.tsx`, `MalusStep.tsx`, `NotifyStep.tsx`, `DoneStep.tsx`
- Modify: `src/components/guest/ProfileSetup.tsx` (new `mode: "tutorial"`: no full-screen wrapper, prefilled, button "Continua"; after successful save — or with no changes and an existing nickname — calls new optional prop `onDone?: () => void`; `"readonly"` behaviour for replay: shows nickname/photo, no inputs, "Continua")

**Interfaces:**
- Consumes: Task 2 (`stepsFor`, `resumeStep`, `marksDoneOnArrival`, `swipeAllowed`, `saveStep`, `readSavedStep`, `clearSavedStep`), Task 3 (`TutorialData`, `completeTutorial`, `finishTutorial`, `acceptRules` from `src/app/(guest)/home/actions.ts`).
- Produces:
  ```ts
  type TutorialFlowProps = {
    path: TutorialPath;
    mode: "first" | "replay";
    data: TutorialData;
    profile: { nickname: string | null; avatarUrl: string | null } | null; // null for access
    push: /* same props SettingsSheet passes to the push/Face ID rows */;
    exitHref: "/home" | "/accesso" | "/host/info";
  };
  export function TutorialFlow(props: TutorialFlowProps): JSX.Element
  ```
  Tour figure steps are rendered via `TourStep` from Task 5 (until then a placeholder card with the title).

Behaviour: full-screen `vv-theme`, segmented progress bar at top, "Indietro" (from step 2), big "Continua" bottom (safe-area aware), horizontal swipe when `swipeAllowed`; `mode === "replay"` → X top-right (→ `exitHref`), no writes (rules step shows "Continua"); access path first run → "Salta" top-right (calls `completeTutorial` then `finishTutorial`, `clearSavedStep`, `router.replace("/accesso")`). On entering a step with `marksDoneOnArrival` in first mode: call `completeTutorial()`; on failure show "Connessione assente. Riprova" with retry and block "Continua" until ok. Rules step button "Ho letto le regole" → `acceptRules()` then next. "Inizia" on `fine` → `finishTutorial()`, `clearSavedStep()`, `router.replace(exitHref)`. Save step id on each change (first mode only). NotifyStep reuses `usePushToggle` / `InstallGuide` / Face ID row exactly as `SettingsSheet` does, with "Più tardi" as secondary.

- [ ] **Step 1:** Add a unit-testable reducer if any non-trivial state appears (else skip); implement components.
- [ ] **Step 2:** Mount temporarily nothing yet — verified in Task 7. Run `npx tsc --noEmit`, `npm run lint` → clean.
- [ ] **Step 3: Commit** `feat(tutorial): flow shell and content steps`.

### Task 5: Tour figures

**Files:**
- Create: `src/components/tutorial/TourStep.tsx`, `src/components/tutorial/figures.tsx`

**Interfaces:**
- Produces: `TourStep({ id }: { id: Extract<StepId, \`tour-${string}\`> }): JSX.Element` — title, ≤2-line text, figure. `figures.tsx` exports one component per tour id, each a phone-frame mock in VV18 style with fake data and highlighted area (violet glow ring), reusing real VV components with fake props where practical (e.g. `Podium`, `MiniTimer`, `TabBar` visuals) else plain JSX.

Content per spec section "Giro dell'app" (8 screens: Home, Allarme missione, Missioni incl. squadre/duelli and prova foto/testo, scheda Malus with segnala/I miei malus/Contesta, Classifica bloccata → rivelazione, Punti + BONUS pop-up + campanella, Impostazioni rows, Swipe animation static under reduced motion).

- [ ] **Step 1:** Implement; replace Task 4 placeholder.
- [ ] **Step 2:** `npx tsc --noEmit`, `npm run lint` → clean.
- [ ] **Step 3: Commit** `feat(tutorial): illustrated tour screens`.

### Task 6: Access path content and gating

**Files:**
- Create: `src/components/tutorial/steps/AccessSteps.tsx` (acc-qr, acc-presenti, acc-navetta with small figures)
- Modify: `src/app/accesso/page.tsx`, `src/app/accesso/presenti/page.tsx` (select `tutorial_done_at`; if null → render `<TutorialFlow path="access" mode="first" … exitHref="/accesso">` instead of content, without `AccessTabBar`/`WakeLock`); add "Rivedi tutorial" link under "Esci" → `/tutorial`.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npx tsc --noEmit`, `npm run lint` → clean.
- [ ] **Step 3: Commit** `feat(tutorial): access path with Salta`.

### Task 7: Guest gating, replay route, Settings entry, end-to-end check

**Files:**
- Modify: `src/app/(guest)/layout.tsx` (non-host guest with `tutorial_done_at == null` → render `TutorialFlow path="guest" mode="first"` full screen instead of the shell and children, whatever guest page was opened; the existing no-nickname branch is subsumed), `src/components/vv/SettingsSheet.tsx` (row "Rivedi tutorial" → `/tutorial`)
- Create: `src/app/tutorial/page.tsx` — signed-out → `/login`; host → guest path, `mode="replay"`, profile = host's, `exitHref="/host/info"`; access → access path replay, `exitHref="/accesso"`; guest → guest path replay, `exitHref="/home"`. Guest who has not done it yet → redirect `/home` (the gate handles it).

- [ ] **Step 1:** Implement.
- [ ] **Step 2: Full checks:** `npm test`, `npm run test:int` (then recreate local host with `npm run create-host`), `npm run lint`, `npx tsc --noEmit` (run `npx next typegen` first if needed), `npm run build` → all green.
- [ ] **Step 3: Browser check with `npm run dev`** (built-in browser pane, visible; mobile viewport 375×812) on local data:
  1. New guest: login → tutorial (no header/tabs, no alarm), steps advance, Indietro works, profile save works, rules accept, malus step, 8 tour screens, notifiche (done written: check DB), "Inizia" → `/home` with shell; reload does not show tutorial again.
  2. Guest mid-way: reload on step "tour-missioni" → resumes there.
  3. Existing-nickname guest with `tutorial_done_at` null → tutorial, profile prefilled, Continua without edits.
  4. Empty rules + empty malus catalog → steps show explanation, no blank.
  5. Access account: `/accesso` and `/accesso/presenti` gated; "Salta" → QR; "Rivedi tutorial" replays with X.
  6. Host: `/host` untouched; Info → "Anteprima tutorial" shows replay, writes nothing.
  7. Settings → "Rivedi tutorial" → replay with X → back to `/home`.
  8. Animazioni ridotte on → no swipe animation in figures.
  9. Offline (DevTools network offline) on "profilo" save and on arrival at "notifiche": error + "Riprova", step kept; back online → Riprova succeeds.
- [ ] **Step 4: Commit** `feat(tutorial): first-access gate, replay route, settings entry`.
