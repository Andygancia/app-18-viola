# Mission Plan ("Piano") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- The host generates, previews and edits the whole evening's mission plan (rows of mission, time and recipient, plus teams) during the arrival phase.
- During the missions phase each row is released at its time, creating the real assignment and a notification.
- Nothing reaches guests before the game starts.

**Architecture:**
- **Migration 0020:** adds mission recipient modes, which replace waves; a host-only `mission_plan` table; the plan window and staleness on `event_settings`; and a SQL release engine run by pg_cron every minute, which replaces `release-due-waves`.
- **Generation:** a pure TS planner computes teams and rows; a DB core writes them.
- **Phase start:** `startMissionsPhase` no longer assigns. It ensures a plan exists, flips the phase and runs the engine once.
- **Late arrivals:** a guest who arrives late is added to the plan instead of receiving immediate assignments.
- **Host UI:** the new section `Piano` replaces `Ondate`, and MissionForm gains `Destinatari`.

**Tech Stack:** Next.js 16.4.6 (cacheComponents, server actions), Supabase Postgres (RLS, pg_cron), Tailwind 4, Vitest (unit and integration).

**Spec:** `docs/superpowers/specs/2026-11-17-piano-missioni-design.md` (Italian, binding)

## Global Constraints

- **Golden rule:** no assignment row and no notification for a guest may be created while `event_settings.phase <> 'missions'`.
  - The engine checks the phase inside the same SQL function.
  - Generation and editing never touch `assignments`.
  - Remove or neuter every path that inserts assignments in the arrival phase.
- **Mission recipient mode (on `missions`):**
  - `recipients text not null default 'normal' check (recipients in ('normal','all','random'))`
  - `random_count int null`, required when `recipients = 'random'` (`check (recipients <> 'random' or random_count > 0)`)
  - `suggested_at timestamptz null`, a suggested time that comes from the old wave's `scheduled_at`
  - **Migration conversion:** a mission with `wave_id` set gets `recipients` from that wave's `target_mode` (`all` → `all`, `random` → `random` with `random_count = target_count`) and `suggested_at = scheduled_at`. Keep the `waves` table and `wave_id` column for history, but nothing reads them any more.
- **Plan table `public.mission_plan`:**
  - **Columns:**
    - `id bigint identity pk`
    - `mission_id bigint null references missions on delete set null`
    - `target text not null check (target in ('user','group','all','random'))`
    - `user_id uuid null references profiles on delete set null`
    - `group_id bigint null references groups on delete set null`
    - `random_count int null`
    - `planned_at timestamptz not null`
    - `status text not null default 'planned' check (status in ('planned','waiting','released','cancelled'))`
    - `released_at timestamptz null`
    - `created_at timestamptz default now()`
  - **Access:** RLS on, host-only policy for select/insert/update/delete via `public.is_host()`, everything revoked from anon. Guests can never read it.
- **Window and staleness (on `event_settings`):** `plan_window_start timestamptz null`, `plan_window_end timestamptz null`, `plan_generated_at timestamptz null`, `plan_stale boolean not null default false`.
  - `plan_stale` is set to true by triggers on insert/update/delete of `missions` and `mission_audience`, and on updates of `event_settings.individual_per_player` or `group_size`. This happens only while `plan_generated_at is not null` and no row is released.
  - Generation clears it.
- **Planner rules (spec "Generazione"):**
  - Eligible guests: `role='guest'`, not host, not disabled. All of them, arrived or not.
  - **Individual:** `individual_per_player` missions per guest from active `kind='individual'`, `recipients='normal'` missions, honouring the audience rules exactly as `pickIndividualMissions` / `audienceAllows` do today. "Only" missions go to every listed person as `target='user'` rows.
  - **Specific** (`kind='specific'`): one `user` row for `target_user_id`.
  - **Group** (`kind='group'`, `recipients='normal'`): build teams with `buildGroups` and the `group_size`/exclusion logic of today, then one `group` row per team per mission, each team at a different time.
  - **Recipient mode `all`/`random`:** a single row with `target='all'` or `'random'` (`random_count`) for individual missions. For group missions, `all` means one row per team at the same time and `random` means N teams chosen at random, again all at the same time.
  - **Times:**
    - random within the window, rounded to the minute;
    - `suggested_at` is used when it falls inside the window;
    - spread evenly (no long gaps, no clumps; e.g. stratified sampling over the window);
    - the same guest or team keeps a minimum gap of `max(5, floor(window_minutes / (rows_for_that_recipient + 1) / 2))` minutes between its rows when feasible.
- **Default window:** if the window is unset at start or generation time, use start = now (rounded up to the next minute) and end = start + 3 h.
- **Generate / Regenerate:**
  - allowed only when `phase = 'arrival'` and no row has `status = 'released'`;
  - deletes every plan row, every `group_members` row and every group, then writes the new ones and sets `plan_generated_at = now()` and `plan_stale = false`;
  - error codes: `not_allowed` (wrong phase or a row already released).
- **Editing a row:** allowed for rows with status `planned`/`waiting`, in any phase.
  - The time can change; the new time must be a valid timestamp.
  - The recipient can change only for `user` rows (any eligible guest that the mission audience allows) and `group` rows (any existing team).
  - A `group` row's team change does not move people.
- **Engine `public.release_due_plan(p_now timestamptz default now()) returns int`:**
  - security definer, service_role only;
  - pg_cron runs `select public.release_due_plan()` every minute (job `release-due-plan`);
  - unschedule `release-due-waves`.
- **Engine per call:**
  - **Phase:** if the phase is not `missions`, return 0.
  - **Candidates:** for each row with status in (`planned`,`waiting`) and `planned_at <= p_now`, in `planned_at, id` order, inside a row lock (`for update skip locked`):
    - **Cancelled mission:** mission missing (null) or `active = false` → `cancelled`.
    - **`user` row, specific mission, or a recipient from an "only" list:** if the target guest is present (`checked_in_at` not null), eligible and allowed by the audience, release to them. Otherwise `waiting`, and `cancelled` once `p_now > plan_window_end`.
    - **`user` row of a normal individual mission:** the target guest if present, eligible and allowed. Otherwise a random present, eligible, allowed guest who has not already got this mission. If there is none, `waiting`.
    - **`group` row:** if the team has at least one present member, release with `assignments.group_id`. Otherwise `waiting`, and `cancelled` after the window end.
    - **`all` row:** release to every present eligible guest the audience allows (or to every team for group missions). If there is none, `waiting`.
    - **`random` row:** release to `random_count` random present eligible allowed guests (or teams). If there are none, `waiting`.
  - **Release:**
    - insert `assignments` with `released_at = p_now`. The existing expiry trigger computes `expires_at`;
    - never duplicate an existing assignment of the same mission for the same user or group;
    - set the row to `released` with `released_at`;
    - call `notify_users(recipient_user_ids, 'wave_released', 'Nuova missione!', <mission title>, '/missioni')`. For group rows, the recipients are the team members.
    - Specific missions keep their existing `notify_specific_assignment` trigger. Do not double-notify those recipients: skip `notify_users` for specific missions.
- **Phase start (`startMissionsPhase`, `src/lib/missions/phase.ts`):**
  - generates the plan first if `plan_generated_at` is null, using the default window if needed;
  - sets the phase to `missions` and calls `release_due_plan()` once (so past-due rows fire immediately);
  - returns `{ players, groups, assignments }`, where `assignments` is the number released in that call;
  - the `missions_started` notification trigger stays.
- **Late guest (`assignLateJoiner` and guest creation):**
  - when a plan exists (`plan_generated_at` not null), add the guest to the plan, in any phase: smallest team (existing `pickTeamFor`), plus `individual_per_player` individual rows at random times in the not-yet-passed part of the window (or the next 30 min if the window has ended);
  - no immediate assignments, except that the next engine run releases any of their due rows;
  - if no plan exists, do nothing (generation will include them);
  - when it runs in the missions phase, it calls `release_due_plan()` afterwards so waiting rows for this guest fire at once.
- **Reset:** `reset_evening()`, whose latest body is in `supabase/migrations/0019_shuttle_return.sql`, also deletes all `mission_plan` rows and sets `plan_window_start/end = null`, `plan_generated_at = null` and `plan_stale = false`. It keeps everything else identical.
- **Host copy (Italian, exact):**
  - **Nav:** `Piano`, replacing `Ondate`; `/host/waves` is removed from the nav and redirects to `/host/plan`.
  - **Page title:** `Piano della serata`.
  - **Window:** label `Fascia oraria`, fields `Dalle` and `Alle` (datetime-local, Europe/Rome, reusing `src/lib/access/rome-time.ts`), button `Salva fascia`.
  - **Buttons:** `Genera missioni` (when no plan) and `Rigenera` (with `window.confirm("Rigenerare il piano? Le modifiche fatte a mano andranno perse.")`).
  - **Stale banner:** `Piano non aggiornato: rigenera.`
  - **Blocked regenerate text:** `Il gioco è partito: il piano non si può più rigenerare.`
  - **Row statuses:** `In programma`, `In attesa`, `Partita`, `Annullata`.
  - **Recipients:** guest label (`guestLabel`), team name, `Tutti`, `{n} a caso`.
  - **Row edit:** `Modifica` → time field plus recipient select (only for user/group rows) → `Salva` / `Annulla`.
  - **Teams summary heading:** `Squadre`. **Counts:** `{n} missioni in programma · {m} partite · {k} annullate`.
  - **Fasi page warning when no plan is generated:** `Non hai ancora generato il piano: verrà creato in automatico all'avvio.`
  - **MissionForm:** field `Destinatari` with options `Normale`, `Tutti`, `N persone a caso` (plus a number input when random). This replaces the wave select, which is removed. It is hidden for `kind='specific'`.
- **Guest side:** no UI change. Guests see missions only once assignments exist. Keep the existing realtime refresh (PhaseListener on assignments INSERT) so the MissionAlarm pops.
- **Tests must cover the golden rule:** generating, editing and adding late guests in the arrival phase create zero `assignments` and zero `notifications`.
- **Migrations:** apply locally only. The production push happens at ship time, after the user approves.
- **Never run `next start` in this checkout.** `npx next build` is allowed; if the permission system blocks it, report that.
- **Command prefix:** `export PATH="$HOME/.local/node/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"; export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"`
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

- **The game starts late:** all past-due rows fire immediately, once each, with no duplicates even if cron runs concurrently (row locks). Tested in Task 4.
- **The host returns to arrival mid-game:** releases pause, and nothing is released or notified while in arrival. Tested in Task 4.
- **A mission is deleted or deactivated after generation:** its rows become `Annullata` and never fire. Tested in Task 4.
- **A late guest arrives during the game:** they get a team and individual rows, and due rows fire at once. Their specific mission row, which was waiting, fires. Tested in Task 4.
- **Regenerate after the first release:** rejected, and nothing changes. Tested in Task 3.

---

### Task 1: Schema, conversion, reset, cron swap

**Files:**
- Create: `supabase/migrations/0020_mission_plan.sql`
- Test: `tests/integration/plan-schema.test.ts`

- [ ] **Step 1: Write failing tests.**
  - Wave missions are converted (`all` / `random` + count + `suggested_at`).
  - A guest client cannot select, insert or update `mission_plan`.
  - The host client can.
  - `plan_stale` turns true on a mission update after `plan_generated_at` is set, and stays false when no plan exists.
  - `reset_evening` clears the plan rows and window fields.
  - `cron.job` contains `release-due-plan` and not `release-due-waves` (query via the service role or SQL).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Write the migration** with the columns, the conversion, the table with RLS, the stale triggers, the redefined `reset_evening`, and the cron swap. The engine function body can be a stub (`return 0` when the phase is not missions) that Task 4 replaces with `create or replace` in a later migration file (`0021_release_plan.sql`). Apply it locally.
- [ ] **Step 4:** Run the tests plus the full `npm run test:int` (re-run waves or notifications alone if they flake; existing wave tests may need updating or removal where they assert the old cron, so update them minimally and say so). Run `npm test`, tsc and lint.
- [ ] **Step 5: Commit** with message `feat(plan): schema, wave conversion, cron swap`.

### Task 2: Pure planner

**Files:**
- Create: `src/lib/plan/generate.ts`
- Test: `tests/unit/plan-generate.test.ts`

**Interfaces:**
- **Input type:** `PlanInput = { guests: string[]; missions: { id: number; kind: "individual"|"specific"|"group"; recipients: "normal"|"all"|"random"; randomCount: number | null; audience: "all"|"except"|"only"; audienceUsers: string[]; targetUserId: string | null; suggestedAt: string | null }[]; individualPerPlayer: number; groupSize: number; existingTeams?: string[][]; windowStart: string; windowEnd: string }`
- **Output type:** `PlanOutput = { teams: string[][]; rows: { missionId: number; target: "user"|"group"|"all"|"random"; userId?: string; teamIndex?: number; randomCount?: number; plannedAt: string }[] }`. `teamIndex` refers to `teams`.
- `generatePlan(input: PlanInput, rng: Rng): PlanOutput`. Reuse `buildGroups`, `pickIndividualMissions` and the audience logic from `src/lib/missions/assign.ts` / `phase.ts`. Move shared pure helpers into `assign.ts` if needed, without behaviour changes.
- `planTimesForLateGuest(input: { individualMissionIds: number[]; windowStart: string; windowEnd: string; now: string }, rng: Rng): string[]`

- [ ] **Step 1: Write failing tests**, with a seeded rng:
  - every guest gets `individualPerPlayer` user rows (or fewer if the pool is short) and respects except/only;
  - "only" missions go to each listed guest;
  - specific gives one row for the target;
  - group: one row per team per normal group mission, at distinct times per team; group `all` gives one row per team at an identical time; group `random` N gives N team rows;
  - individual `all` / `random` give a single row;
  - all times lie inside the window and are whole minutes;
  - `suggestedAt` is used when inside the window;
  - the per-recipient minimum gap holds for a feasible input;
  - no long gaps: the largest gap between consecutive rows is ≤ 2 × (window / rows) for ≥ 10 rows;
  - deterministic for the same seed;
  - late-guest times lie in the remaining window, or the next 30 minutes after the end.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npm test`, tsc and lint.
- [ ] **Step 5: Commit** with message `feat(plan): pure planner`.

### Task 3: Plan cores (generate, edit, late guest, window)

**Files:**
- Create: `src/lib/plan/manage.ts`
- Test: `tests/integration/plan-manage.test.ts`

**Interfaces:**
- `setPlanWindowCore(admin, start: string | null, end: string | null): Promise<{ error: "invalid" | null }>`. `invalid` covers end ≤ start.
- `generatePlanCore(admin, now = new Date(), rng = Math.random): Promise<{ error: "not_allowed" | null; rows?: number; teams?: number }>`. It loads the eligible guests, missions and audiences, uses the default window when unset (and saves it), writes the teams and rows, and sets the generated and stale flags.
- `editPlanRowCore(admin, id: number, patch: { plannedAt?: string; userId?: string; groupId?: number }): Promise<{ error: "not_found" | "not_allowed" | "invalid" | null }>`
- `addGuestToPlanCore(admin, userId: string, now = new Date(), rng = Math.random): Promise<void>`
- `type PlanView` / `loadPlanCore(admin): Promise<PlanView>` returns the window, flags, phase, rows with mission title, recipient label and status, teams with member labels, and counts.

- [ ] **Step 1: Write failing integration tests.**
  - **Golden rule:** generate in arrival → rows and teams exist, and zero `assignments` and zero `notifications` were created.
  - Regenerate replaces everything.
  - Regenerate after setting one row to `released` → `not_allowed`, unchanged.
  - Generate in the missions phase → `not_allowed`.
  - Edit: the time changes; the recipient changes for a user row and a group row; editing a released row → `not_allowed`; a guest disallowed by the audience → `invalid`.
  - `addGuestToPlanCore`: the guest joins the smallest team and gets individual rows in the remaining window, with zero assignments.
  - Window validation.
  - `loadPlanCore` returns labels and counts.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the new tests, `npm run test:int` in full, `npm test`, tsc and lint.
- [ ] **Step 5: Commit** with message `feat(plan): generate, edit and late-guest cores`.

### Task 4: Release engine, phase start, late joiner

**Files:**
- Create: `supabase/migrations/0021_release_plan.sql` (the full `release_due_plan`)
- Modify:
  - `src/lib/missions/phase.ts`: `startMissionsPhase` per the Global Constraints; `assignLateJoiner` now delegates to `addGuestToPlanCore` plus the engine. Remove the now-unused immediate-assignment paths and `ensureReleasedWaveAssignments`.
  - `src/lib/guests/manage.ts` and `src/lib/auth/login.ts` call sites, if their signatures change.
  - The existing tests that assert the old immediate-assignment behaviour (update them to the plan behaviour, minimally).
- Test: `tests/integration/plan-release.test.ts`

- [ ] **Step 1: Write failing tests** (use `p_now` to control time):
  - the arrival phase releases nothing;
  - in missions, a due user row for a present guest → an assignment with `released_at = p_now`, the row `released`, one notification;
  - a not-yet-due row is untouched;
  - normal individual with the target absent → reassigned to a present allowed guest;
  - a specific row with the target absent → `waiting`, then `cancelled` after the window end, and it fires when the target checks in before the end;
  - a group row with no present member → `waiting`; it fires once a member is present, for the team;
  - an `all` row → all present eligible guests; `random` N → exactly N;
  - a deactivated or deleted mission → `cancelled`;
  - two concurrent engine calls → no duplicate assignments;
  - `startMissionsPhase` with no plan → it generates one, flips the phase and releases past-due rows; with a plan, it releases the past-due rows only;
  - late joiner in missions → added to the plan, and their due rows released;
  - back to arrival → the next engine call releases nothing.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npm run test:int` in full, `npm test`, tsc and lint.
- [ ] **Step 5: Commit** with message `feat(plan): release engine and phase start`.

### Task 5: Host UI (Piano page, MissionForm, nav, Fasi warning)

**Files:**
- Create:
  - `src/app/host/plan/page.tsx`
  - `src/components/host/PlanAdmin.tsx` (client), and smaller components as needed
- Modify:
  - `src/app/host/layout.tsx` (nav: `Piano` replaces `Ondate`)
  - `src/app/host/waves/page.tsx` (redirect to `/host/plan`)
  - `src/components/host/MissionForm.tsx` and `src/lib/missions/manage.ts` (the `Destinatari` field replaces the wave select)
  - `src/app/host/phases/page.tsx` (no-plan warning)
  - `src/app/host/actions.ts`: new actions `setPlanWindow(startLocal: string | null, endLocal: string | null)`, `generatePlan()`, `editPlanRow(id, patch with plannedLocal?: string, userId?, groupId?)`. Validation and `requireHostForAction()` first; Rome conversions via `rome-time.ts`.

- [ ] **Step 1: Build** per the exact copy in the Global Constraints, in host style, readable at 375 px. The rows list is ordered by time, with a status badge per row and an inline editor.
- [ ] **Step 2: Verify.**
  - Run tsc, lint, `npm test` and `npx next build`.
  - Browser check: headless Chrome via CDP against the dev server at :3000, or `fetch` plus DOM checks. The built-in pane is unreliable when hidden.
  - As a local host:
    - set the window and generate; check rows and teams;
    - edit a row's time and recipient;
    - check the stale banner after editing a mission;
    - in missions, check that regenerate is blocked;
    - check the MissionForm `Destinatari` save and load round-trip.
- [ ] **Step 3: Commit** with message `feat(plan): host Piano page and mission recipients`.

### Task 6: End-to-end rehearsal and ship

- [ ] **Step 1: Production-mode worktree** under `/private/tmp`, with only `.env.local` copied in, local Supabase, and `next start -p 3100`.
- [ ] **Step 2: Headless Chrome with a host and a guest:**
  - generate a plan with a window starting now, and check that the guest sees nothing and gets no notification in arrival;
  - start missions, then within about 1–2 minutes the guest's first row fires: the mission appears, the alarm shows and a notification row exists;
  - edit a future row's time to now+1 min and check it fires.
  - Cron runs every minute locally. If local pg_cron is not running, call `release_due_plan()` via the service role and say so.
- [ ] **Step 3:** Clean up and report.
- [ ] **Step 4 (after the user approves):**
  - apply 0020 and 0021 to production first;
  - then merge to main and push.
