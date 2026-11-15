# Bonus Points Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The host gives discretionary bonus points to one or more guests from a new "Bonus" dashboard section. The section has a history with an "Annulla" button per row. Each guest sees a full-screen VV18 "BONUS +N PUNTI" pop-up.

**Architecture:**
- Migration 0017 adds the `bonus_points` table (host-only RLS). It redefines `leaderboard()` and `my_points()` to add bonus sums, and adds the notification kind `bonus`.
- A server-side core (`src/lib/bonus/manage.ts`, run with the service role after `requireHostForAction`) inserts the rows and their notifications in one SQL function call, so the two are atomic.
- The guest `NotificationListener` routes `kind = 'bonus'` to a new `BonusOverlay` instead of the toast.

**Tech Stack:** Next.js 16.4.6 (App Router, server actions, cacheComponents/Suspense), Supabase Postgres + Realtime, Tailwind 4 VV18 tokens, Vitest (unit and integration).

**Spec:** `docs/superpowers/specs/2026-11-15-bonus-points-design.md`

## Global Constraints

- **Points:** integers 1–1000, enforced in the DB (`check (points between 1 and 1000)`) and in the core.
- **Recipients:**
  - only profiles with `role = 'guest'`, `is_host = false`, `disabled_at is null`, checked at insert time;
  - other ids are rejected with error `invalid_guest` (nothing inserted);
  - an empty list gives error `no_guests`.
- **Notification:**
  - kind `bonus`, title `BONUS`, body `+N punti` (N the points), url `/home`;
  - created via `notify_users` in the same function call as the insert, so web push works like the other kinds;
  - **annullare does not notify.**
- **Totals:**
  - `leaderboard().points` and `my_points()` = mission points + sum of bonuses;
  - `completed` is unchanged (missions only);
  - signatures and grants stay the same as in 0016/0003.
- **Lifecycle:** `reset_evening()` deletes all bonus rows. `bonus_points.user_id` references `profiles(id)` `on delete cascade`.
- **Access:**
  - guests and access users cannot select, insert or delete `bonus_points` (revoke all from anon and authenticated; no guest policy);
  - all host operations go through server actions guarded by `requireHostForAction()` and use `createAdminClient()`.
- **Copy (Italian, exact):**
  - nav label `Bonus`;
  - page title `Bonus`;
  - button `Assegna`;
  - history heading `Storico`;
  - row button `Annulla`;
  - empty history `Nessun bonus assegnato.`;
  - overlay `BONUS` and `+N PUNTI`.
- **Overlay look and behaviour:**
  - VV18 tokens and fonts only (`font-display`, `font-vv-mono`; never `font-mono`/`font-sans` on the guest side);
  - lasts 3000 ms, closes on tap;
  - plays `playSound("success")` once per notification id;
  - particles and pulses only under `motion-safe:`;
  - several bonuses arriving together are shown one after another.
- **Migrations:** apply locally only. Production `db push` happens only at ship time, after the user approves.
- **Never run `next start`:** it loads production env.
- **Command prefix:** `export PATH="$HOME/.local/node/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"; export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"`
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

- **Disabled or access user in the selection** (e.g. a stale page after the host disabled someone): the whole call fails with `invalid_guest` and nothing is inserted. Tested in Task 1.
- **Guest reading `bonus_points` directly:** zero rows or a permission error, never others' bonuses. Tested in Task 1.
- **Annulla on an already-annulled row** (double click, two tabs): it is a no-op, with no error page. Tested in Task 1.
- **Several bonuses arriving together:** each shows in turn, and none is lost or replayed on `router.refresh`. Tested in Task 3.
- **Annulla after the guest saw the pop-up:** the totals drop and no new notification is created. Tested in Task 1.

---

### Task 1: Database, scoring and core

**Files:**
- Create:
  - `supabase/migrations/0017_bonus_points.sql`
  - `src/lib/bonus/manage.ts`
- Modify:
  - `tests/integration/helpers.ts`: `resetDb` also clears `bonus_points`, if it lists tables explicitly.
- Test: `tests/integration/bonus.test.ts`

**Interfaces:**
- Produces, in SQL:
  - `public.bonus_points(id bigint identity pk, user_id uuid not null references profiles on delete cascade, points int not null check 1..1000, created_at timestamptz not null default now())`;
  - `public.award_bonus(p_user_ids uuid[], p_points int) returns int`: security definer, executable by `service_role` only. It validates the recipients and inserts one row per distinct id, calls `notify_users(ids, 'bonus', 'BONUS', '+'||p_points||' punti')` and returns the row count. It raises `no_guests` or `invalid_guest`;
  - the `notifications.kind` check gains `'bonus'`;
  - `leaderboard()` and `my_points()` are redefined;
  - `reset_evening()` is redefined to delete from `bonus_points`. Copy its latest body, which is in migration 0016 if redefined there, otherwise 0012.
- Produces, in TS (`src/lib/bonus/manage.ts`):
  - `type BonusError = "no_guests" | "invalid_guest" | "invalid_points"`
  - `awardBonusCore(admin: SupabaseClient, userIds: string[], points: number): Promise<{ error: BonusError | null }>` validates the points (an integer 1–1000) before calling the RPC, and maps the RPC exceptions.
  - `revokeBonusCore(admin: SupabaseClient, id: number): Promise<void>` deletes by id. A missing row is not an error.
  - `type BonusRow = { id: number; user_id: string; display_name: string; nickname: string | null; points: number; created_at: string }`
  - `listBonusesCore(admin: SupabaseClient): Promise<BonusRow[]>` returns the newest first.

- [ ] **Step 1: Write the failing integration tests** in `tests/integration/bonus.test.ts`, using `admin`, `createGuest` and `resetDb` from `./helpers`:
  - **`awards points to several guests and notifies each`:**
    - `awardBonusCore(admin, [a, b], 15)` returns `{ error: null }`;
    - each guest's `client.rpc("my_points")` is `15`;
    - each guest sees one `notifications` row with `kind 'bonus'`, `title 'BONUS'` and `body '+15 punti'`.
  - **`leaderboard adds bonus to mission points, completed unchanged`:**
    - set-up: one approved 10-point mission (reuse the leaderboard.test pattern), then a bonus of 5;
    - the host leaderboard row has `points` 15 and `completed` 1.
  - **`rejects invalid points`:** 0, 1001 and 2.5 each give `{ error: "invalid_points" }`, and no rows are inserted.
  - **`rejects disabled, access or host recipients atomically`:** `[validGuest, disabledGuest]` gives `invalid_guest`, and `bonus_points` stays empty for both.
  - **`empty list`:** gives `no_guests`.
  - **`revoke removes points without notifying and is idempotent`:**
    - after `revokeBonusCore` twice on the same id: `my_points` is 0 and no throw;
    - the notification count is unchanged.
  - **`guests cannot read or write bonus_points`:** a guest client's select returns no rows or an error; an insert errors.
  - **`reset clears bonuses`:** after `admin.rpc("reset_evening")`, `bonus_points` has 0 rows.
  - **`listBonusesCore returns newest first with names`.**
- [ ] **Step 2:** Run `npx vitest run --config vitest.integration.config.ts tests/integration/bonus.test.ts` (check `package.json` `test:int` for the real config path). Expected: FAIL (missing module and table).
- [ ] **Step 3: Write migration 0017** per the Interfaces above.
  - **Kind check:** drop and re-add the `notifications_kind_check` constraint, with the existing kinds plus `bonus`. Check the actual constraint name in the DB.
  - **Leaderboard:** compute the bonus sum per user in a separate CTE and add it to the mission sum, so the assignment join doesn't multiply it.
  - **Apply locally** with the project's local migration command (see how earlier tasks applied 0016, e.g. `npx supabase migration up` against the local stack).
- [ ] **Step 4: Implement `src/lib/bonus/manage.ts`** per the Interfaces.
- [ ] **Step 5:** Run the bonus tests, then the full `npm run test:int`. If waves or notifications flake under load, re-run them alone. Expected: PASS, including the existing leaderboard, evenings and reset tests.
- [ ] **Step 6: Commit** with message `feat(bonus): bonus_points table, scoring and core`.

### Task 2: Host "Bonus" section

**Files:**
- Create:
  - `src/app/host/bonus/page.tsx`
  - `src/components/host/BonusAdmin.tsx` (client)
- Modify:
  - `src/app/host/actions.ts` (two actions)
  - `src/app/host/layout.tsx` (add `{ href: "/host/bonus", label: "Bonus" }` to `LINKS`, after `Classifica`)

**Interfaces:**
- Consumes: `awardBonusCore`, `revokeBonusCore`, `listBonusesCore` and `BonusRow` from Task 1.
- Produces:
  - `awardBonus(userIds: string[], points: number): Promise<{ error: string | null }>` maps `BonusError` to Italian messages:
    - `no_guests` → `Scegli almeno un invitato.`
    - `invalid_points` → `I punti devono essere un numero intero da 1 a 1000.`
    - `invalid_guest` → `Uno degli invitati scelti non può ricevere bonus. Ricarica la pagina.`
  - `revokeBonus(id: number): Promise<void>`
  - Both call `requireHostForAction()` first and `revalidatePath("/host", "layout")` after.

- [ ] **Step 1: Build the page.**
  - It is a server component inside Suspense, following the other host pages (e.g. `src/app/host/guests/page.tsx`).
  - It loads the eligible guests (`role='guest'`, not host, not disabled), labelled with `guestLabel` from `src/lib/profile/label.ts` and sorted in Italian order, plus `listBonusesCore`.
  - It renders `<BonusAdmin guests={...} history={...} />`.
- [ ] **Step 2: Build `BonusAdmin`.**
  - **Selection:** a checkbox list of guests, with a "Tutti" toggle and a points number input (min 1, max 1000, step 1, default 10).
  - **Assegna:** the button is disabled while pending or when nothing is selected. On success it clears the selection, keeps the points value and shows a short confirmation `Bonus assegnato.`. On error it shows the error text.
  - **Storico:** one row per bonus with name (nickname), `+N`, time `HH:MM` and an `Annulla` button that asks for confirmation (`window.confirm("Annullare questo bonus?")`).
  - **Empty history:** `Nessun bonus assegnato.`
  - **Style:** host style (zinc, white cards), like `GuestAdmin`.
- [ ] **Step 3: Verify.**
  - Run `npx tsc --noEmit`, `npm run lint`, `npm test` and `npx next build`.
  - In the browser with `npm run dev` (another dev server may already serve :3000; reuse it), as a local host:
    - award 10 to two local guests; check that the history shows two rows and the host leaderboard totals rose;
    - Annulla one row; check that the row disappears and the total drops.
- [ ] **Step 4: Commit** with message `feat(bonus): host Bonus section`.

### Task 3: Guest BONUS pop-up

**Files:**
- Create:
  - `src/components/vv/BonusOverlay.tsx`
  - `src/lib/vv/bonus-queue.ts`
- Modify: `src/components/guest/NotificationListener.tsx`
- Test: `tests/unit/bonus-queue.test.ts`

**Interfaces:**
- Produces:
  - `parseBonusPoints(body: string): number | null` parses `"+15 punti"` to `15`, otherwise `null`.
  - `type BonusItem = { id: number; points: number }`
  - `enqueueBonus(queue: BonusItem[], item: BonusItem): BonusItem[]` ignores an id that is already queued or already shown. The caller passes the shown ids via a `Set` held in a ref: `enqueueBonus(queue, item, seen: Set<number>)`.
  - `BonusOverlay({ points, onDone }: { points: number; onDone: () => void })` is a full-screen fixed overlay (z above the toasts and MissionAlarm's level; check the z-index MissionAlarm uses).
    - It shows `BONUS` (`font-vv-mono`, `tracking-widest`, `text-vv-lilac`) and `+{points} PUNTI` (`font-display`, large, `text-vv-text`).
    - It plays `playSound("success")` once on mount.
    - It calls `onDone` after 3000 ms or on tap.
    - It has particles like `ProofSuccess`, under `motion-safe:` only.

- [ ] **Step 1: Write the failing unit tests:**
  - **`parseBonusPoints`:** `"+15 punti"` → 15, `"+1000 punti"` → 1000, `"ciao"` → null.
  - **`enqueueBonus`:**
    - appends a new item;
    - ignores a duplicate id that is still queued;
    - ignores an id in `seen`;
    - keeps arrival order for three items.
- [ ] **Step 2:** Run `npx vitest run tests/unit/bonus-queue.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `bonus-queue.ts`, `BonusOverlay` and the listener change.
  - **Routing:** the realtime payload's `kind` decides. `bonus` rows go to the queue, not to the toast, and play no `notify` sound (the overlay plays `success`).
  - **Vibration:** keep it.
  - **Display:** the head of the queue is shown; `onDone` pops it and adds the id to `seen`.
  - **Refresh:** keep `router.refresh()` so the header points update.
- [ ] **Step 4: Verify.**
  - Run the unit tests, `npx tsc --noEmit`, `npm run lint` and `npx next build`.
  - In the browser, logged in as a local guest at `/home`, award a bonus from a second tab or with an admin script, e.g. `awardBonusCore` via a one-off `node --env-file=.env.local` script against **local** Supabase only. Check that:
    - the overlay appears with the right number, closes after about 3 s or on tap, and the header points update;
    - two quick bonuses show one after the other;
    - with "Animazioni ridotte" on, there are no particles.
- [ ] **Step 5: Commit** with message `feat(bonus): BONUS pop-up for guests`.

### Task 4: Ship

- [ ] After the user approves:
  - apply migration 0017 to production (`npx supabase db push --yes`, linked project);
  - merge to main, push;
  - check that Vercel deploys.
