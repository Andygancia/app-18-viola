# Access Role & Account Disable Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- An "Accesso" user type whose only screen is the entry QR.
- Host-controlled disabling and re-enabling of any non-host account.

**Architecture:**
- **Database (migration 0016):** adds `profiles.role` and `profiles.disabled_at`. SQL functions that list players or guests exclude `role = 'access'`.
- **Access user flow:** the TS guest lists and assignment code do the same exclusion. Access users are routed to a new `/accesso` page.
- **Disable mechanism:** uses a Supabase Auth ban plus a `disabled_at` check in `src/proxy.ts` on every request.

**Tech Stack:** Next.js 16 App Router (`src/proxy.ts`, server actions, `cacheComponents`), Supabase Postgres + RLS + Auth admin API, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-14-access-role-disable-design.md`

## Global Constraints

- **Role values:** `role` is one of `guest | access`, default `guest`. Hosts keep `is_host = true` and `role = 'guest'`.
- **Access users are excluded from:**
  - missions and assignments;
  - groups;
  - leaderboard;
  - check-in;
  - songs (host list);
  - saved evenings;
  - mission audience lists;
  - game notifications (`notify_users` and the phase notification players);
  - the nickname setup screen.
- **Access users must not be checked in:** `setCheckedInCore` rejects them with `Error("access_user")`, and `createGuestCore` creates them with `checked_in_at = null`.
- **Copy (Italian):**
  - type selector options: "Invitato" and "Accesso";
  - guests page section: "Accessi";
  - buttons: "Disabilita" and "Riabilita";
  - badge: "Disabilitato";
  - login and disabled message: "Accesso disabilitato. Chiedi all'organizzatore.";
  - access page text: "Scansiona per entrare" under the QR, with "VV18" on top.
- **Disable:** `admin.auth.admin.updateUserById(id, { ban_duration: "876000h" })` plus `disabled_at = now()`.
- **Enable:** `ban_duration: "none"` plus `disabled_at = null`.
- **The host can never be disabled:** the action returns `{ ok: false, error: "cannot_disable_host" }`.
- **Command prefix:** `export PATH="$HOME/.local/node/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"; export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"`
- **Local migrations:** use `npx supabase migration up`, never `--remote`/`--linked` before Task 4.
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

- **Disabled user with an already-open session:** the next request (page or server action) signs them out and lands on `/login?disabled=1` showing the message. Tested in Task 3.
- **Disabled user logging in with a correct PIN:** gets "disabled", not "PIN errato", and the login-attempt counter is not punished. Tested in Task 3.
- **Access user during startMissionsPhase, Riassegna and wave release:** receives no assignment and joins no group. Tested in Tasks 1 and 2.
- **Re-enabled user:** logs in again with the same credentials, and data is intact. Tested in Task 3.
- **Passkey (Face ID) login of a disabled user:** refused. Tested in Task 3.

---

### Task 1: Migration 0016

**Files:**
- Create: `supabase/migrations/0016_access_role.sql`
- Test: `tests/integration/access-role-sql.test.ts`

**Interfaces:**
- **Produces:**
  - the two columns;
  - `grant select (role, disabled_at) on profiles to authenticated` (column grants, like 0014; no update grant).
- **Redefines** the latest versions of these functions, adding `and p.role = 'guest'` (or equivalent) wherever non-host players are selected:
  - `leaderboard()`, copied from 0014;
  - `release_wave`, copied from 0012;
  - `notify_users` and the phase-notification function, copied from 0006 (the lines selecting `where not is_host`);
  - `set_mission_audience`, copied from 0015 or 0013, whichever defines it last; it only stores guest ids.
- **Leaves `reset_evening` unchanged:** it deletes all non-host users, access users included.
- **Before copying a function,** find its latest definition with `grep -n "function public.<name>" supabase/migrations/*.sql`.

Steps:

- [ ] **Step 1: Write failing tests.**
  - `leaderboard excludes access users`.
  - `release_wave gives nothing to an access user`. The access user has `checked_in_at` set via admin to prove that the role, not check-in, excludes them.
  - `notify_users skips access users`.
  - `set_mission_audience ignores access user ids`.
  - `guest can read own role and disabled_at but cannot update them`.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Write and apply** the migration.
- [ ] **Step 4: Run** the full integration and unit suites. Expected: all pass.
- [ ] **Step 5: Commit** with message `feat(db): access role and disabled_at`.

### Task 2: Access user type and /accesso page

**Files:**
- Create:
  - `src/app/accesso/page.tsx`
  - `src/components/access/WakeLock.tsx`
  - `src/lib/qr.ts`
- Modify:
  - `src/lib/guests/manage.ts` (`createGuestCore` gains `role?: "guest" | "access"`; `setCheckedInCore` rejects access users)
  - `src/app/host/actions.ts` (`createGuest` accepts `role`)
  - `src/components/host/GuestAdmin.tsx`
  - `src/app/host/guests/page.tsx`
  - `src/lib/auth/destination.ts`
  - `src/app/home/page.tsx`
  - `src/app/leaderboard/page.tsx`
  - `src/app/host/qr/page.tsx`
  - `src/lib/missions/phase.ts`
  - host pages that list guests: `missions`, `missions/audience`, `songs`, `phases`, `host/page.tsx`
  - `src/lib/evenings/save.ts`
- Test: `tests/integration/access-role.test.ts`, `tests/unit/destination.test.ts` (if pure)

**Interfaces:**
- **Produces:**
  - `loginQrDataUrl(origin: string): Promise<string>` in `src/lib/qr.ts`. It holds the QR generation currently in `host/qr/page.tsx`, and both pages use it;
  - `postLoginPath` returning `"/host" | "/home" | "/accesso"`.
- **Routing:**
  - `/accesso` requires a signed-in user with `role = 'access'`; anyone else is redirected to `postLoginPath`;
  - `/home` and `/leaderboard` redirect access users to `/accesso`;
  - `/accesso` is added to the proxy's protected paths.
- **Access page design:**
  - near-black background `#0B0711`;
  - "VV18" in violet `#A855F7`;
  - QR on a white rounded card, so it scans reliably;
  - "Scansiona per entrare" under the QR;
  - a small "Esci" link.
- **WakeLock:** a client component that requests `navigator.wakeLock.request("screen")` when supported, and re-requests it on `visibilitychange`. It silently does nothing otherwise.
- **Guests page:**
  - a type select (default "Invitato") in the create form;
  - access users listed in an "Accessi" section, without check-in controls and without nickname/avatar moderation.
- **TS exclusions:** add `.eq("role", "guest")` to every non-host profile query in phase.ts (players), the host lists, phases and host home counts, and save.ts.

Steps:

- [ ] **Step 1: Write failing tests:**
  - `createGuestCore with role access creates an unchecked access profile`;
  - `setCheckedInCore rejects an access user`;
  - `startMissionsPhase ignores an access user even if checked_in_at is set`;
  - `postLoginPath returns /accesso for access users`;
  - `saveEveningCore excludes access users`.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** the changes.
- [ ] **Step 4: Verify.** Run `npx tsc --noEmit` (build first if route types are missing), lint, the unit and integration suites, and `npx next build`.
- [ ] **Step 5: Commit** with message `feat: access user type with QR-only page`.

### Task 3: Disable / re-enable accounts

**Files:**
- Create: `src/lib/guests/disable.ts`
- Modify:
  - `src/app/host/actions.ts`
  - `src/components/host/GuestAdmin.tsx`
  - `src/lib/auth/login.ts`
  - `src/lib/auth/messages.ts`
  - `src/app/login/page.tsx` (show the message for `?disabled=1`)
  - `src/proxy.ts`
  - the passkey login verification in `src/lib/auth/passkey-actions.ts`
- Test: `tests/integration/disable.test.ts`

**Interfaces:**
- **Produces:**
  - `setUserDisabledCore(admin, id: string, disabled: boolean): Promise<{ ok: true } | { ok: false; error: "cannot_disable_host" | "not_found" }>`, which applies the ban or unban and sets `disabled_at`;
  - host action `setUserDisabled(id, disabled)`, which calls `requireHostForAction()`, validates the UUID and revalidates `/host` (layout).
- **Login:** `loginWithNameCore` returns `{ ok: false, error: "disabled" }` when the matched profile has `disabled_at`. In that case it deletes the just-registered attempt, the same way a successful login does, so the lockout counter is not affected.
- **Proxy:** after `getUser()`, if there is a user, read the user's own `profiles.disabled_at` with the same client (one query). If set:
  - `supabase.auth.signOut()`;
  - redirect to `/login?disabled=1`, copying cookies as the existing redirect does.
  - Skip this check on `/login` itself, to avoid a redirect loop.
- **Passkey:** the passkey sign-in path refuses users whose `disabled_at` is set, with the same `"disabled"` error.

Steps:

- [ ] **Step 1: Write failing tests:**
  - `disable sets disabled_at and bans`: a subsequent password sign-in fails, and `loginWithNameCore` returns `disabled`;
  - `enable clears it and login works again with data intact`: the nickname is still present;
  - `host cannot be disabled`;
  - `disabled login does not increase login_attempts`;
  - a passkey-path unit or integration check, whichever the existing passkey tests make practical.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** the changes. Then add the "Disabilita / Riabilita" button (behind `confirm()`) and the "Disabilitato" badge for every non-host row in GuestAdmin, guests and access users alike.
- [ ] **Step 4: Verify.** Run tsc, lint, the full suites, and next build.
- [ ] **Step 5: Commit** with message `feat(host): disable and re-enable accounts`.

### Task 4: Ship

- [ ] **Dry run:** `npx supabase db push --remote --dry-run`. Only 0016 should be listed.
- [ ] **Push the migration:** with the user's go-ahead, push with `--yes` and verify the columns with a read-only query.
- [ ] **Deploy:** merge to main and run `git push origin main`.
