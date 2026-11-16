# Navetta Return Time + Auto Mode + Host Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- The driver's trip follows an automatic mode (andata before a host-set return time, ritorno after it), and the host can still force a trip manually.
- The host shuttle section is redesigned as one clear card.

**Architecture:**
- Migration 0019 adds `'auto'` to `event_settings.shuttle_trip` (the new default) and adds `event_settings.shuttle_return_at`.
- A pure `effectiveTrip(mode, returnAt, now)` decides the trip.
- `loadShuttleCore` returns `mode`, `returnAt` and the effective `trip`, so the driver page works unchanged.
- The driver boarding rule uses the effective trip.
- The host card is rewritten.

**Tech Stack:** Next.js 16.4.6 (App Router, cacheComponents, server actions), Supabase Postgres, Tailwind 4, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-16-navetta-orario-design.md`. The previous navetta spec, `docs/superpowers/specs/2026-11-16-navetta-design.md`, still applies where this one is silent.

## Global Constraints

- **DB, migration 0019:**
  - The `event_settings.shuttle_trip` check becomes `in ('auto','none','out','back')`, with default `'auto'`.
  - `update public.event_settings set shuttle_trip = 'auto' where shuttle_trip = 'none';` runs once in the migration.
  - New column `event_settings.shuttle_return_at timestamptz null`.
  - `reset_evening()`, whose latest body is in `supabase/migrations/0018_shuttle.sql`, now sets `shuttle_trip = 'auto'` and `shuttle_return_at = null`. Everything else stays identical, including the grants.
- **Types:** `ShuttleMode = "auto" | "none" | "out" | "back"` (stored). `ShuttleTrip = "none" | "out" | "back"` (effective, unchanged).
- **`effectiveTrip(mode, returnAt: string | null, now: Date): ShuttleTrip`:**
  - `auto` → `back` if `returnAt` is set and `now >= returnAt`, otherwise `out`;
  - `none`, `out` and `back` → themselves.
- **Driver rule:** a boarding write by the driver requires the **effective** trip to be `back` at the moment of the write (server time). All other driver and host rules are unchanged from the previous plan.
- **Time zone:** all host input and display uses Europe/Rome. Conversion is DST-correct. The host enters date and time with `<input type="datetime-local">`.
  - `romeLocalToUtcIso("2026-05-17T01:30")` → `"2026-05-16T23:30:00.000Z"` (CEST, UTC+2).
  - `romeLocalToUtcIso("2026-01-10T01:30")` → `"2026-01-10T00:30:00.000Z"` (CET, UTC+1).
  - `utcIsoToRomeLocal` is the inverse, giving `YYYY-MM-DDTHH:mm`.
- **Host copy (Italian, exact):**
  - **Card title:** `Navetta`.
  - **Selector label:** `Navetta per l'autista`, options `Automatico`, `Andata`, `Ritorno`, `Nessuna`.
  - **Status line:** `Ora l'autista vede: ANDATA` / `RITORNO` / `NESSUN VIAGGIO`, followed by a parenthesis:
    - `(automatico · ritorno dalle HH:MM del DD/MM)` in auto mode with a time;
    - `(automatico · orario del ritorno non impostato)` in auto mode without one;
    - `(manuale)` in manual modes.
  - **Return time field label:** `Ritorno dalle`, buttons `Salva` and `Cancella orario`.
  - **Counters:** `Andata {n} · presenti {p}` and `Ritorno {m} · saliti {s}`.
  - **Table headers:** `Nome`, `Andata`, `Ritorno`, `Salito`.
  - **Salito cell:**
    - effective trip `back` and the guest has Ritorno → button `Segna salito` / `Annulla salito`;
    - otherwise `Salito` if boarded, else `—`.
  - **Bulk buttons:** `Tutti all'andata` and `Tutti al ritorno`. They set the flag to true for all eligible guests.
- **Who counts:** only profiles with `role = 'guest'`, `is_host = false` and `disabled_at is null`, as before.
- **Writes:** only through server actions with `requireHostForAction()` (host) or the existing driver action, using the service role after the checks. No new grants for authenticated users. `event_settings` is already selectable.
- **Never run `next start` in this checkout:** it loads production env. For production-mode checks, use a temporary git worktree under `/private/tmp` with only `.env.local` copied in, against LOCAL Supabase. Clean up afterwards.
- **Commands:** run `npx next build` normally in the main checkout. That is allowed and loads `.env.production.local` only for the build, with no DB writes. If the permission system blocks it for you, report that and the controller runs it.
- **Command prefix:** `export PATH="$HOME/.local/node/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"; export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"`
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

- **Return time crossing midnight and DST:** the stored UTC value and the displayed Rome time agree. Tested in Task 1.
- **The driver page at the return time:** it switches to ritorno within about 30 s, and a tap one second before the time is rejected. Tested in Task 1 (core, with an injected `now`) and checked in Task 3.
- **Mode `none` forced manually:** the driver sees `Nessun viaggio in corso.` even after the return time. Tested in Task 1.
- **Bulk buttons:** they never tick disabled, access or host profiles. Tested in Task 1.
- **The existing production row with `none`:** it becomes `auto` after the migration. Tested in Task 1 by a migration test against local, or by a SQL check.

---

### Task 1: DB, effective trip, cores

**Files:**
- Create:
  - `supabase/migrations/0019_shuttle_return.sql`
  - `src/lib/access/rome-time.ts`
- Modify: `src/lib/access/shuttle.ts`
- Test:
  - `tests/unit/shuttle.test.ts` (extend)
  - `tests/unit/rome-time.test.ts`
  - `tests/integration/shuttle.test.ts` (extend)

**Interfaces:**
- `src/lib/access/rome-time.ts`:
  - `romeLocalToUtcIso(local: string): string | null` returns null for invalid input;
  - `utcIsoToRomeLocal(iso: string): string`;
  - `formatRomeHmDm(iso: string): { hm: string; dm: string }`, e.g. `{ hm: "01:30", dm: "17/05" }`.
- `src/lib/access/shuttle.ts`:
  - `type ShuttleMode = "auto" | "none" | "out" | "back"`
  - `effectiveTrip(mode: ShuttleMode, returnAt: string | null, now: Date): ShuttleTrip`
  - `loadShuttleCore(client, now = new Date()): Promise<{ mode: ShuttleMode; returnAt: string | null; trip: ShuttleTrip; rows: ShuttleRow[] }>`. `trip` is the effective trip.
  - `setShuttleModeCore(admin, mode: ShuttleMode): Promise<void>` replaces `setShuttleTripCore`. Remove the old name or keep it as an alias only if callers need it.
  - `setShuttleReturnAtCore(admin, returnAt: string | null): Promise<void>`
  - `setAllShuttleCore(admin, field: "out" | "back", value: true): Promise<void>` applies only to eligible guests.
  - `setBackBoardedCore(admin, actor, guestId, boarded, now = new Date())`: for drivers it checks `effectiveTrip(mode, returnAt, now) === "back"`.

- [ ] **Step 1: Write failing tests.**
  - **Unit:**
    - `effectiveTrip`, all branches, including `now` exactly equal to `returnAt` → `back`;
    - Rome conversions for the two constraint examples, round trip and invalid input;
    - `formatRomeHmDm`.
  - **Integration:**
    - the default mode is `auto` after `resetDb`;
    - the migration turns `none` into `auto`, checked with a SQL statement or by documenting that `resetDb` reseeds;
    - a driver tap is allowed in `auto` with `returnAt` in the past, and rejected with `returnAt` in the future or null (`not_allowed`, unchanged);
    - forced `none` rejects even with a past `returnAt`;
    - `setAllShuttleCore` ticks only eligible guests;
    - `reset_evening` restores `auto` and null.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Write migration 0019 and apply it locally,** then implement the cores.
- [ ] **Step 4: Update callers so tsc passes:**
  - `src/app/host/actions.ts`: rename or replace the trip action with `setShuttleMode(mode)`, and add `setShuttleReturnAt(local: string | null)` (converting with `romeLocalToUtcIso`; invalid input throws `invalid`) and `setAllShuttle(field)`. Validate inputs and keep `requireHostForAction()` first.
  - `src/app/accesso/presenti/page.tsx` keeps using `trip` (now effective).
  - Add minimal changes to `ShuttleAdmin` only so it compiles. The redesign is Task 2.
- [ ] **Step 5: Run the checks:** `npm test`, `npm run test:int` in full (re-run flaky waves or notifications alone), tsc and lint.
- [ ] **Step 6: Commit** with message `feat(navetta): auto mode with return time`.

### Task 2: Host card redesign

**Files:**
- Modify:
  - `src/components/host/ShuttleAdmin.tsx` (rewrite)
  - `src/app/host/guests/page.tsx` (pass `mode`, `returnAt`, effective `trip` and counters; move `loadShuttleCore` into the existing `Promise.all`)

**Interfaces:** consumes the Task 1 actions and types.

- [ ] **Step 1: Build the card** per the spec mock-up, in host style (white card, zinc borders, rounded-2xl, clear spacing). Layout:
  - title;
  - status line;
  - a row with the selector (4 segmented buttons) and the return-time field (`datetime-local` pre-filled with `utcIsoToRomeLocal(returnAt)`, plus `Salva` and `Cancella orario`);
  - the counters;
  - the table, styled as a CSS grid with column headers, the name left and three centred columns, and readable on a phone at 375 px (horizontal layout preserved, names truncate);
  - the bulk buttons.
- [ ] **Step 2: Keep the existing behaviours:** `useSafeTransition` pending states, inline errors, sorting and labels.
- [ ] **Step 3: Verify.**
  - Run tsc, lint, `npm test` and `npx next build`.
  - In the browser at :3000 (another session's dev server; don't start or kill it), as a local host, at 1280 px and 375 px widths:
    - change the mode;
    - set and clear the time, and check that the status line text updates correctly;
    - tick boxes and use the bulk buttons;
    - mark boarding in an effective ritorno.
- [ ] **Step 4: Commit** with message `feat(navetta): clearer host shuttle card`.

### Task 3: End-to-end verification in a real browser

**Files:** none, unless a bug is found. If one is, fix it with a test and commit it as `fix(navetta): …`.

- [ ] **Step 1: Production-mode server.** Use a temporary `/private/tmp` worktree of HEAD with only `.env.local` copied in, then `npm ci`, `npx next build` and `npx next start -p 3100`, against local Supabase.
- [ ] **Step 2: Drive two headless Chrome profiles over CDP** (throwaway `--user-data-dir` under `/private/tmp`): host and driver (local access user "Porta"; PIN from `guest_pins` via the service role in `.env.local`). Use a local guest too (e.g. "anna"; set a nickname via the service role if missing).
  - **Scenario A:** mode `auto`, no time. The host ticks Andata for anna, and the driver page shows ANDATA with anna under `NON ANCORA ARRIVATI`. Anna logs in (first login sets `checked_in_at`; reset it via the service role first if already set), and after ≤ 30 s anna shows under `PRESENTI`.
  - **Scenario B:** the host ticks Ritorno for anna and sets the return time to 1 minute in the future. The driver still sees ANDATA. After the time passes, within about 30 s the driver page shows RITORNO with anna under `NON ANCORA SALITI`. The driver taps anna, and she moves to `SALITI` and is persisted in the DB. The host card shows `Salito`.
  - **Scenario C:** the host forces `Nessuna`, and the driver sees `Nessun viaggio in corso.` A driver tap on a stale ritorno page rolls back with `Non riuscito, riprova.`
  - **Scenario D:** the host forces `Andata` after the return time, and the driver sees ANDATA.
  - **Scenario E:** after `reset_evening` via the service role, the mode is `auto`, the time is cleared and the flags are cleared.
- [ ] **Step 3:** Record the results per scenario in the report. Kill Chrome and the server, and remove the worktree and profiles.

### Task 4: Ship

- [ ] After the user approves:
  - apply migration 0019 to production **first** (`npx supabase db push --remote --yes`);
  - then merge to main and push.
