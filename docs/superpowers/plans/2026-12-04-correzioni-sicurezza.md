# Correzioni di sicurezza — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the six findings of the 2026-12-04 security review: 8-digit host code + escalating lockouts + hidden login names, database-enforced proofs, per-reporter malus limit, push endpoint allowlist, security headers, no writes from disabled accounts.

**Architecture:** Rules live in Postgres (new migrations 0042–0045: SQL functions, triggers, RLS policies), with small Next.js changes for the new host features (change code, unlock, banner), the login form, push validation and headers. Each DB task ships its own migration so it can be applied to the local stack with `npx supabase migration up` without a reset.

**Tech Stack:** Next.js 16 (App Router, server actions, `cacheComponents`), Supabase (Postgres RLS, Auth, Storage), Vitest (unit + integration against local Supabase).

**Spec:** `docs/superpowers/specs/2026-12-04-correzioni-sicurezza-design.md`

## Global Constraints

- Work only in the worktree `/Users/andygancia/Desktop/claude/compleanno-app-security` on branch `feat/security-fixes`. Never touch `/Users/andygancia/Desktop/claude/compleanno-app` (other sessions use it), never switch branches there, never `git stash`.
- Never run `next start`, `npm run build` against production env, or anything in `sim-test/`. Browser checks only with `npm run dev` (local Supabase via `.env.local`).
- Never contact production: no `--linked`, no `--remote`, no `supabase db push`, no `git push`. No `.env*` file is ever printed.
- Database changes = new files `supabase/migrations/0042_login_lockout.sql`, `0043_hide_login_name.sql`, `0044_proof_check.sql`, `0045_malus_reporter_limit.sql`, `0046_active_user.sql` (spec said one 0042; split per task so each applies locally without reset — planner's call). Apply locally with `npx supabase migration up`. If a local migration must be edited after applying, `npx supabase db reset` (LOCAL only) is allowed.
- Every redefined function starts from its LATEST version: `register_login_attempt` ← 0007, `report_malus` ← 0028, `contest_malus` ← 0030, `start_vote` and `cast_vote` ← 0038. Keep `security definer`, `set search_path = public`, and re-issue the same `revoke`/`grant` lines.
- Policies are recreated with `drop policy if exists <name> on <table>;` then `create policy`.
- Integration tests: `npm run test:int -- tests/integration/<file>.test.ts` (needs `npx supabase status` up). They wipe the local DB (`resetDb`). Unit: `npm test`.
- Copy (Italian, exact): see each task. Host code = exactly 8 digits; guest PIN = exactly 4 digits.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. The current production host (4-digit PIN, `host_code_set_at` null) must still log in after 0042 and see the banner — Task 1 test "host with 4-digit pin still logs in".
2. PostgREST returns `locked_until` as the string `"infinity"` for a permanent block; `new Date("infinity")` is NaN — Task 1 unit test on `lockState`.
3. The proof trigger must not break legitimate flows (photo after upload, text proof, no-proof mission, duel, `/votazione` via `start_vote`) — Task 5 tests + full `vote-sql`, `duel`, `missions` integration suites.
4. Parallel malus reports must not exceed 3 in 10 minutes — Task 6 concurrency test.
5. A disabled guest with a still-valid token is refused on direct writes, and works again after re-enable — Task 7 tests.

---

### Task 0: Worktree setup

- [ ] **Step 1:** In the worktree run `npm ci` (lockfile install; no new packages).
- [ ] **Step 2:** Copy the local env without reading it: `cp ../compleanno-app/.env.local .env.local` (local Docker keys only; gitignored). Do NOT copy `.env.production.local`.
- [ ] **Step 3:** `npx supabase status` → stack running (if not, `npx supabase start`). Then `npm test` → all unit tests PASS (baseline).

### Task 1: Escalating lockout + 4/8-digit login code

**Files:**
- Create: `supabase/migrations/0042_login_lockout.sql`, `src/lib/auth/lockout.ts`, `tests/unit/lockout.test.ts`, `tests/integration/lockout-sql.test.ts`
- Modify: `src/lib/auth/credentials.ts`, `src/lib/auth/login.ts`, `src/lib/auth/messages.ts`, `src/app/login/login-form.tsx:43-47`, `tests/unit/credentials.test.ts`, `tests/integration/guests.test.ts` (only if the existing lockout test needs the new semantics)

**Interfaces:**
- Produces: column `login_attempts.lock_level int not null default 0`; column `profiles.host_code_set_at timestamptz null` (+ `grant select (host_code_set_at) on public.profiles to authenticated`); `register_login_attempt(p_login_name text) returns table(failures int, locked_until timestamptz)` (same signature); `lockState(row: { failures: number; locked_until: string | null } | null, now: number): "open" | "locked" | "blocked"`; `validateLoginCode(code: string): boolean` (`/^(\d{4}|\d{8})$/`); `validateHostCode(code: string): boolean` (`/^\d{8}$/`); `LoginError` gains `"blocked"`.

- [ ] **Step 1: SQL tests** in `tests/integration/lockout-sql.test.ts` calling `admin.rpc("register_login_attempt", { p_login_name })`:
  - `"first lock is 5 minutes"`: 6 calls on a guest name → 6th returns `failures: 6`, `locked_until` ≈ now + 5 min (±30 s).
  - `"second lock is 1 hour"`: after the first lock, set `locked_until` to the past via admin, 6 more calls → `locked_until` ≈ now + 60 min; row `lock_level = 1`.
  - `"third lock is permanent"`: same again → `locked_until === "infinity"`; a 7th call still returns `"infinity"`.
  - `"host lock is always 5 minutes"`: host profile (`createGuest("Capo", { host: true })`), three lock cycles → every `locked_until` ≈ now + 5 min, never `"infinity"`.
  - `"unknown name escalates like a guest"`.
- [ ] **Step 2:** Run them → FAIL.
- [ ] **Step 3: Write `0042_login_lockout.sql`.** Columns above; redefine `register_login_attempt` (plpgsql, `#variable_conflict use_column`, atomic: `insert … on conflict do nothing` then `select … for update`, then update). Per call:
  - timed lock expired (`locked_until is not null and locked_until <> 'infinity' and locked_until <= now()`): `failures = 1`, `locked_until = null`, `lock_level = lock_level + 1`;
  - else `failures = failures + 1`; if new failures > 5 and `locked_until is null`: `locked_until = now() + d`, where d = 5 min if the name belongs to a host (`exists (select 1 from profiles where login_name = p_login_name and is_host)`) or `lock_level = 0`; 1 hour if `lock_level = 1`; `'infinity'` if `lock_level >= 2`.
  - return `failures, locked_until`. Same revoke/grant as 0007 (service_role only).
- [ ] **Step 4:** `npx supabase migration up`; run SQL tests → PASS.
- [ ] **Step 5: Unit tests** `tests/unit/lockout.test.ts`: `lockState(null, now) === "open"`; `{failures: 3, locked_until: null}` → open; `{failures: 6, locked_until: future ISO}` → locked; `{failures: 6, locked_until: "infinity"}` → blocked; `{failures: 6, locked_until: past ISO}` → locked (failures > 5 means the attempt being made is over the limit — matches today's `attempt.failures > MAX_FAILURES` rule); `{failures: 2, locked_until: past ISO}` → open. In `credentials.test.ts`: `validateLoginCode` accepts `"0123"`, `"01234567"`, rejects `"12345"`, `"123456789"`, `"12a4"`; `validateHostCode` accepts only 8 digits.
- [ ] **Step 6:** Implement `lockState` in `src/lib/auth/lockout.ts`, validators in `credentials.ts`. In `loginWithNameCore` replace the lock check with `lockState(attempt, Date.now())`: `"blocked"` → `{ ok: false, error: "blocked" }`, `"locked"` → `"locked"`; after the counted attempt and before the profile lookup, `!validateLoginCode(input.pin)` → `invalid_credentials`. Add to `AUTH_MESSAGES`: `blocked: "Troppi tentativi. Chiedi all'host di sbloccarti."`. Login form: `pattern="\d{4}|\d{8}"`, `maxLength={8}`, keep `inputMode="numeric"`; update any "4 cifre" helper text on that field to "PIN".
- [ ] **Step 7: Integration test** in `tests/integration/lockout-sql.test.ts` (uses `loginWithNameCore` like `guests.test.ts` does): `"host with 4-digit pin still logs in"` (host created with `createGuest("Capo", { host: true, pin: "4321" })` → `loginWithNameCore(... { name: "Capo", pin: "4321" })` ok) and `"permanent block reports blocked even with the right pin"`.
- [ ] **Step 8:** `npm test` and `npm run test:int -- tests/integration/lockout-sql.test.ts tests/integration/guests.test.ts` → PASS (adjust the existing "five failures lock the name" test only if its expectations change; they should not).
- [ ] **Step 9:** Commit `feat(auth): escalating login lockout and 4/8-digit codes`.

### Task 2: Hide login names from guests

**Files:**
- Create: `supabase/migrations/0043_hide_login_name.sql`
- Modify: `src/app/host/guests/page.tsx:32-37` (profiles query → `createAdminClient()` after `requireHost()`), any other session-client read of `login_name` found by `grep -rn "login_name" src` or `select("*")` on profiles.
- Test: `tests/integration/rls.test.ts` (add case)

- [ ] **Step 1: Test** `"guest cannot read login_name"`: guest client `from("profiles").select("login_name")` → error (permission denied); `select("id, display_name, nickname")` still works; host page data path (admin) still returns `login_name`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** `0043_hide_login_name.sql`: `revoke select (login_name) on public.profiles from authenticated;`. Switch the guests page query to the admin client.
- [ ] **Step 4:** `npx supabase migration up`; test → PASS; `npm run test:int -- tests/integration/guests.test.ts tests/integration/guest-detail.test.ts tests/integration/rls.test.ts` → PASS.
- [ ] **Step 5:** Commit `fix(db): guests can no longer read login names`.

### Task 3: Host 8-digit code — change, banner, scripts

**Files:**
- Create: `src/lib/auth/host-code.ts`, `src/components/host/HostCodeForm.tsx`, `src/components/host/shell/HostCodeBanner.tsx`, `scripts/unlock-login.mjs`, `tests/integration/host-code.test.ts`
- Modify: `src/app/host/actions.ts` (new action), `src/app/host/settings/page.tsx` (form card), `src/app/host/layout.tsx` (banner inside `HostGuard`), `src/lib/guests/manage.ts` (`updateGuestCore` refuses host PIN), `src/lib/auth/messages.ts` (`GUEST_MESSAGES.host_code`), `scripts/create-host.mjs`, `README.md` (section "4. Diventare host" + new "Sbloccare un accesso")

**Interfaces:**
- Consumes: `validateHostCode`, `pinToPassword`, `usernameToEmail`, `SignInFn` (from `login.ts`).
- Produces: `changeHostCodeCore(admin: SupabaseClient, signIn: SignInFn, userId: string, current: string, next: string): Promise<{ ok: true } | { ok: false; error: "not_host" | "wrong_code" | "invalid_code" }>`; server action `changeHostCode(input: { current: string; next: string }): Promise<{ error: string | null }>`; `GuestError` gains `"host_code"`.

- [ ] **Step 1: Tests** (`host-code.test.ts`, signIn via a fresh anon client like `guests.test.ts`'s `signInFn()`):
  - `"host changes 4-digit pin to 8-digit code"`: ok; old PIN login fails; new code login via `loginWithNameCore` ok; `guest_pins` row of host gone; `host_code_set_at` not null.
  - `"wrong current code is refused"` → `wrong_code`, nothing changed.
  - `"new code must be 8 digits"` (`"1234"`, `"123456789"`, `"abcdefgh"`) → `invalid_code`.
  - `"guest cannot use it"` → `not_host`.
  - `"updateGuestCore refuses a host pin"` → `{ ok: false, error: "host_code" }`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `changeHostCodeCore`: load `username, is_host` via admin; `not_host` if not host; `invalid_code` unless `validateHostCode(next)`; verify with `signIn(usernameToEmail(username), pinToPassword(current, username))` → error = `wrong_code`; then `admin.auth.admin.updateUserById(userId, { password: pinToPassword(next, username) })`, delete `guest_pins` where `user_id`, update `host_code_set_at = now()`. The action: `requireHostForAction()`, signIn through a throwaway `createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })` from `@supabase/supabase-js` (never the cookie client), messages: `wrong_code` → "Codice attuale errato", `invalid_code` → "Il nuovo codice deve avere 8 cifre", success → `revalidatePath("/host", "layout")`. `updateGuestCore`: select `is_host` with the target; host + `pin` given → `host_code`; `GUEST_MESSAGES.host_code = "Il codice dell'host si cambia da Impostazioni"`.
- [ ] **Step 4:** Tests → PASS.
- [ ] **Step 5: UI.** Settings page: new `hv-card` "Il tuo codice di accesso" with `HostCodeForm` (client; fields "Codice attuale", "Nuovo codice (8 cifre)", "Ripeti il nuovo codice"; all `inputMode="numeric"`, `type="password"`, `autoComplete="off"`; mismatch → "I due codici non coincidono" client-side; button "Cambia codice"; success text "Codice cambiato"). `HostCodeBanner` (server, rendered by `HostGuard` after `requireHost()`, reads own `host_code_set_at` with the session client): when null, a non-dismissible `hv-note` warning on every host page: "Il tuo codice è ancora di 4 cifre: cambialo in Impostazioni." with a link to `/host/settings`. Follow the `hv-*` classes in `globals.css`.
- [ ] **Step 6: Scripts + README.** `create-host.mjs`: require `/^\d{8}$/` ("il codice host deve avere esattamente 8 cifre"), drop the `guest_pins` uniqueness check and insert, set `host_code_set_at` on the profile insert, usage text `<codice di 8 cifre>`. `unlock-login.mjs "<nome>"`: same env loading as `create-host.mjs`, normalizes the name exactly like `normalizeName` (NFD, strip combining marks, collapse spaces, trim, lowercase), deletes `login_attempts` where `login_name`, prints "Sbloccato: <nome>" or "Nessun blocco per <nome>". `package.json`: scripts `unlock-login` (`node --env-file=.env.local scripts/unlock-login.mjs`) and `unlock-login:prod` (`node scripts/unlock-login.mjs`). README: update host creation to 8 digits; add "Sbloccare un accesso" (Sblocca accesso in the guest page; emergency for the host: `node --env-file=.env.production.local scripts/unlock-login.mjs "Nome"`).
- [ ] **Step 7:** Browser check with `npm run dev`: create a local host with `node --env-file=.env.local scripts/create-host.mjs "Codhost" 24681357`, then on the LOCAL db only (`npx supabase db query "update public.profiles set host_code_set_at = null where login_name = 'codhost'"`, no `--linked`/`--remote`) to simulate an old host. Log in: banner visible on /host and /host/missions; change code in Impostazioni; banner gone; log out/in with the new code works, old one fails. `npx tsc --noEmit` (run `npx next typegen` first if PageProps types are missing), `npm run lint` → clean.
- [ ] **Step 8:** Commit `feat(host): 8-digit host code with change form and banner`.

### Task 4: Unlock from host + passkey clears lock

**Files:**
- Create: `src/lib/auth/unlock.ts`, `tests/integration/unlock.test.ts`
- Modify: `src/app/host/actions.ts` (action `unlockLogin`), `src/lib/guests/detail.ts` (`GuestDetail.loginLock`), `src/components/host/guest-detail/Actions.tsx` (button), the guest detail page, `src/app/host/guests/page.tsx` (badge), `src/lib/auth/passkey.ts` (`finishPasskeyLoginCore`)

**Interfaces:**
- Consumes: `lockState` (Task 1).
- Produces: `loginLockStates(admin: SupabaseClient, loginNames: string[]): Promise<Map<string, "open" | "locked" | "blocked">>`; `unlockLoginCore(admin: SupabaseClient, userId: string): Promise<void>` (deletes the `login_attempts` row of that profile's `login_name`); action `unlockLogin(userId: string): Promise<void>` (`requireHostForAction`, UUID check, `revalidatePath("/host", "layout")`); `GuestDetail.loginLock: "open" | "locked" | "blocked"`.

- [ ] **Step 1: Tests:** `"unlock clears a permanent block"` (row with `locked_until = 'infinity'` → after `unlockLoginCore` no row, login with right PIN ok); `"loginLockStates reports locked and blocked"`; `"passkey login clears the lock"` — extend the existing passkey integration pattern (`tests/integration/passkey.test.ts`) so a successful `finishPasskeyLoginCore` deletes the owner's `login_attempts` row.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. In `finishPasskeyLoginCore` add `login_name` to the owner select and, after the disabled check, delete its `login_attempts` row (log, never fail the login on cleanup error).
- [ ] **Step 4:** Tests → PASS.
- [ ] **Step 5: UI.** Guest detail: when `loginLock !== "open"`, show "Accesso bloccato" (blocked) or "Accesso bloccato per qualche minuto" (locked) and a button "Sblocca accesso". Guests list: a small `hv-badge` "Bloccato" next to the name when not open. Check with `npm run dev` on the local DB (lock a local guest with 16 wrong attempts or SQL), `tsc`, lint.
- [ ] **Step 6:** Commit `feat(host): show and clear login blocks; passkey login clears them`.

### Task 5: Database-enforced proofs

**Files:**
- Create: `supabase/migrations/0044_proof_check.sql`, `tests/integration/proof-check-sql.test.ts`
- Modify: `src/lib/missions/submit.ts` (map `inactive`)

**Interfaces:**
- Produces: trigger `check_submission_proof` (BEFORE INSERT on `public.submissions`, function `private.check_submission_proof()`, security definer, `search_path = public`, execute revoked from public/anon/authenticated). BEFORE triggers fire alphabetically, so it runs before `guard_duel_submission` and `set_submission_status`. Errors: `inactive`, `invalid_proof`.

- [ ] **Step 1: Tests** (guest client inserting directly into `submissions`, like `rls.test.ts`; missions/assignments created with admin; phase `missions`):
  - photo mission: `photo_path: null` → error `invalid_proof`; path of another user → `invalid_proof`; correct path `<uid>/<id>.jpg` but no file → `invalid_proof`; after uploading a tiny JPEG with the guest client to `proofs/<uid>/<id>.jpg` → insert ok.
  - text mission: photo set → `invalid_proof`; note `"   "` → `invalid_proof`; note `"fatto"` → ok.
  - no-proof mission (`requires_photo=false`, `requires_text=false`): photo set → `invalid_proof`; null → ok.
  - inactive mission → `inactive`.
  - auto-approve mission without photo (requires_photo) → `invalid_proof` (the original exploit).
  - guest-supplied `mission_title`/`author_label` are stored as null.
  - `/votazione` still works: `start_vote` on a vote mission returns `"ok"` (vote flag path skipped).
  - service-role insert (admin) with odd shape is not blocked.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Write the trigger function. Skip when `current_setting('vv.vote_start', true) = 'on'`, when `auth.uid() is null`, or when `public.is_host()`. Read mission via `assignments.mission_id`; if not found, return new (RLS rejects it anyway). Rules exactly as spec §2 (text: `photo_path is null` and `char_length(btrim(note)) between 1 and 500`; photo: `photo_path = new.submitted_by::text || '/' || new.id::text || '.jpg'` and `exists (select 1 from storage.objects o where o.bucket_id = 'proofs' and o.name = new.photo_path)`; otherwise `photo_path is null`). Always set `new.mission_title := null; new.author_label := null` for guest inserts. Note `new.id` has its default applied before BEFORE triggers.
- [ ] **Step 4:** `npx supabase migration up`; tests → PASS. Then `npm run test:int -- tests/integration/vote-sql.test.ts tests/integration/vote.test.ts tests/integration/duel.test.ts tests/integration/missions.test.ts tests/integration/keep-proofs.test.ts tests/integration/delete-proof.test.ts tests/integration/mission-detail.test.ts` → PASS (fix tests that inserted guest proofs without files only by uploading a file or using admin, never by weakening the trigger).
- [ ] **Step 5:** `submit.ts`: `/inactive/` in the error message → `{ ok: false, error: "inactive" }` (before the generic fallback). Unit/integration still pass.
- [ ] **Step 6:** Commit `fix(db): proofs must match the mission's requirements`.

### Task 6: Per-reporter malus limit

**Files:**
- Create: `supabase/migrations/0045_malus_reporter_limit.sql`
- Modify: `src/lib/malus/manage.ts` (`MalusError` + `mapMalusError` gain `"too_many"`), `src/app/(guest)/malus/actions.ts` (`REPORT_MESSAGES.too_many`), `tests/integration/malus-sql.test.ts`, `tests/integration/malus.test.ts` (mapper case)

- [ ] **Step 1: Tests:** `"fourth report in 10 minutes is refused"` (anna reports 3 different targets/types → ok; 4th → `too_many`); `"parallel reports cannot beat the limit"` (5 `Promise.all` reports from one guest, distinct target/type pairs → exactly 3 rows); `"limit frees after 10 minutes"` (move `created_at` back 11 min via admin → next report ok); `mapMalusError("ERROR: too_many") === "too_many"`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Redefine `report_malus` from 0028: after the `invalid_guest` check, `perform pg_advisory_xact_lock(hashtextextended('malus-reporter:' || me::text, 0));` then if `(select count(*) from public.malus_reports where reporter_id = me and created_at > now() - interval '10 minutes') >= 3` → `raise exception 'too_many'`. Rest unchanged. Message: `"Hai fatto troppe segnalazioni: riprova tra qualche minuto."`.
- [ ] **Step 4:** `npx supabase migration up`; malus suites → PASS.
- [ ] **Step 5:** Commit `fix(malus): at most 3 reports per guest every 10 minutes`.

### Task 7: No writes from disabled accounts

**Files:**
- Create: `supabase/migrations/0046_active_user.sql`, `tests/integration/active-user-sql.test.ts`

**Interfaces:**
- Produces: `private.is_active_user() returns boolean` (stable, security definer, `search_path = public`; true iff a profile with `id = auth.uid()` exists and `disabled_at is null`; `revoke all … from public, anon; grant execute … to authenticated`).

- [ ] **Step 1: Tests:** create a guest, keep its signed-in client, then set `disabled_at` via admin (do NOT ban: the point is the still-valid token). With that client each must fail: insert into `song_requests`; delete own song; update own `nickname`; insert a valid proof (file uploaded before disabling); upload to `avatars/<uid>/x.jpg`; upload to `proofs/<uid>/y.jpg`; `rpc("contest_malus")` → error `disabled`; `rpc("start_vote")` → `"not_yours"`; `rpc("cast_vote")` → `"not_voter"`. After clearing `disabled_at`, the song insert works again. Another active guest is unaffected.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Migration: the helper; recreate policies adding `and private.is_active_user()`: `submissions_guest_insert` (body from 0004), `song_requests_own_insert`, `song_requests_own_delete`, `profiles_update_own` (in `using` and `with check`, keep `is_host = false`), storage `proofs_guest_insert`, `avatars_insert_own`, `avatars_update_own`, `avatars_delete_own_or_host` (only the own-folder branch, keep `or public.is_host()`). Redefine `contest_malus` (0030: `raise exception 'disabled'` first), `start_vote` (0038: return `'not_yours'` first), `cast_vote` (0038: return `'not_voter'` first) when not active.
- [ ] **Step 4:** `npx supabase migration up`; test → PASS; run `rls`, `guest-profile`, `malus`, `vote-sql`, `disable` suites → PASS.
- [ ] **Step 5:** Commit `fix(db): disabled accounts cannot write`.

### Task 8: Push endpoint allowlist

**Files:**
- Create: `src/lib/push/endpoints.ts`, `tests/unit/push-endpoints.test.ts`
- Modify: `src/lib/push/actions.ts` (`savePushSubscription`), `src/lib/push/dispatch.ts`, existing dispatch unit/integration tests if they use fake endpoints (switch them to an allowed host such as `https://fcm.googleapis.com/fcm/send/test`)

**Interfaces:**
- Produces: `isAllowedPushEndpoint(endpoint: string): boolean`.

- [ ] **Step 1: Tests:** allowed: `https://fcm.googleapis.com/fcm/send/abc`, `https://updates.push.services.mozilla.com/wpush/v2/x`, `https://web.push.apple.com/abc`, `https://wns2-par02p.notify.windows.com/w/?token=x`, `https://android.googleapis.com/gcm/send/x`. Refused: `http://fcm.googleapis.com/x`, `https://evil.com/fcm.googleapis.com`, `https://fcm.googleapis.com.evil.com/x`, `https://user:pw@fcm.googleapis.com/x`, `https://fcm.googleapis.com:8443/x`, `https://localhost/x`, `"not a url"`. Dispatch: a stored subscription with a refused endpoint is not sent and is deleted (counted in `removed`).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement with `new URL()`: protocol `https:`, no username/password, empty port, hostname equal to or ending with `.`+ one of `fcm.googleapis.com`, `android.googleapis.com`, `push.services.mozilla.com`, `web.push.apple.com`, `notify.windows.com`. `savePushSubscription` throws "Invalid subscription" when refused. `dispatchNotification` skips + deletes refused ones before calling `send`.
- [ ] **Step 4:** `npm test` (+ `npm run test:int -- tests/integration/notifications.test.ts` if it covers dispatch) → PASS.
- [ ] **Step 5:** Commit `fix(push): only real push services`.

### Task 9: Security headers

**Files:**
- Modify: `next.config.ts`
- Create: `tests/unit/security-headers.test.ts`

- [ ] **Step 1: Test:** import the default export of `next.config.ts`, `await config.headers!()` → one entry with `source: "/:path*"` containing exactly: `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(), microphone=()`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Add `async headers()` to `nextConfig`. **Step 4:** Test PASS.
- [ ] **Step 5:** `npm run dev`: load `/login` (check response headers with the browser network panel or `curl -sI http://localhost:3000/login`), log in as a local guest, open a mission with photo upload, confirm the service worker registers and no console errors. Commit `feat: security headers`.

### Task 10: Whole-branch checks

- [ ] `npm test`, `npm run lint`, `npx tsc --noEmit` → clean.
- [ ] `npm run test:int` (full suite, local) → PASS. Afterwards recreate a local host for the user with `node --env-file=.env.local scripts/create-host.mjs "Localhost" <8 cifre>` and tell them the code only in the final report.
- [ ] Update the spec's "Vincoli" line about one migration → "migrazioni 0042–0046" and note the publishing order for later: `db push` of 0042–0046 first, then code; first thing after deploy: the host changes the code in Impostazioni.
- [ ] Commit `docs: security fixes notes`.
