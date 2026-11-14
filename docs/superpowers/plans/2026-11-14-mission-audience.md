# Mission Audience Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** For each individual or group mission, the host chooses who can receive it: everyone, everyone except some guests, or only some guests (guaranteed).

**Architecture:**
- **Data:** a column `missions.audience` plus a host-only table `mission_audience`.
- **Server assignment:** the TS assignment code (`src/lib/missions/phase.ts`) applies the filters to the start of the missions phase, to "Riassegna" and to late joiners.
- **Waves:** a redefined `release_wave` SQL function applies them to waves.
- **Host UI:** a new host subpage, `/host/missions/audience`, edits the setting.

**Tech Stack:** Next.js 16 App Router (server actions, `cacheComponents`), Supabase Postgres + RLS, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-14-mission-audience-design.md`

## Global Constraints

- **Values:** `audience` is one of `all | except | only`, default `all`. Applies only to missions with `kind in ('individual','group')`; specific missions are untouched.
- **"Solo" is guaranteed:**
  - individual: every checked-in chosen guest gets it, on top of their N random missions, and it never enters the random pool;
  - group: every team with at least one chosen member gets it.
- **"Tutti tranne":**
  - individual: the random draw never gives it to an excluded guest;
  - group: a team with at least one excluded member never gets it.
- **Assignments already given are never removed** when the setting changes.
- **Reset serata** sets every mission back to `all` and empties `mission_audience`.
- **UI copy is Italian:** page title "Chi riceve cosa"; options "Tutti" / "Tutti tranne…" / "Solo…"; labels "Solo: Marco, Giulia" and "Esclusi: N"; warning "Nessuno selezionato: questa missione non arriverà a nessuno".
- **Command prefix:** `export PATH="$HOME/.local/node/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"; export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"`
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

- **Random wave + "only" mission:** chosen guests get it even if the random draw skipped them. Tested in Task 1.
- **Late joiner who is excluded** from an individual mission of a released "all" wave: does not get it. Tested in Task 2.
- **Guest excluded from every individual mission:** gets fewer than N, no crash. Tested in Task 2 unit.
- **"Only" list that becomes empty after a guest is deleted:** assigns nothing and shows the warning. Tested in Task 2 and Task 3.
- **Saving the audience of a specific mission, or an unknown id:** rejected. Tested in Task 3.

---

### Task 1: Schema, RLS, waves and reset (migration 0012)

**Files:**
- Create: `supabase/migrations/0012_mission_audience.sql`
- Modify: `tests/integration/helpers.ts` (add `public.mission_audience` to the truncate list)
- Test: `tests/integration/audience-sql.test.ts`

**Interfaces:**
- Produces:
  - `missions.audience text not null default 'all' check (audience in ('all','except','only'))`;
  - table `public.mission_audience(mission_id bigint references missions on delete cascade, user_id uuid references profiles on delete cascade, primary key (mission_id, user_id))`, RLS on, a single policy `for all using (public.is_host()) with check (public.is_host())`.

Steps:

- [ ] **Step 1: Write failing tests** in `audience-sql.test.ts`. Use the `createGuest`, `admin` and `resetDb` helpers; set the phase to `missions`; create groups with `admin`.
  - `release_wave all: except skips excluded guest`. 3 guests, wave `all`, individual mission `audience='except'` excluding B. Expect assignments for A and C only.
  - `release_wave random: only mission goes to chosen guests regardless of draw`. 4 guests, wave `random` with `target_count=1`, individual mission `only` [B, C]. Expect exactly B and C.
  - `release_wave group: except skips teams with an excluded member, only picks teams with a chosen member`.
    - Setup: team1 = {A, B}, team2 = {C}, wave `all`.
    - Missions: group mission X `except` [B]; group mission Y `only` [C].
    - Expect X → team2 only and Y → team2 only.
  - `guest cannot read mission_audience`: `guest.client.from("mission_audience").select()` returns `[]`. `host.client` sees the rows.
  - `reset_evening sets audience back to all and empties mission_audience`.
- [ ] **Step 2: Run** `npx vitest run tests/integration/audience-sql.test.ts` → FAIL (the column does not exist).
- [ ] **Step 3: Write the migration.**
  - Add the column, the table and the RLS policy.
  - Redefine `release_wave` by copying its 0006 body, with these filters on the two inserts:
    - **Individual**, filter `m.audience <> 'only'` plus `not (m.audience = 'except' and exists (select 1 from mission_audience a where a.mission_id = m.id and a.user_id = p))`. Then a third insert for `m.audience = 'only'` selecting `a.user_id` from `mission_audience` joined to checked-in non-host profiles. Its returned user ids are added to `recipients`.
    - **Group**, for `except`: no member of `g` is in that mission's `mission_audience`. For `only`: the mission takes the groups from `group_members gm join mission_audience a on a.user_id = gm.user_id and a.mission_id = m.id`, ignoring the random draw.
  - Redefine `reset_evening` (copy of 0009) adding `update public.missions set audience = 'all' where true;` and `delete from public.mission_audience where true;`.
  - Keep the revoke/grant lines.
- [ ] **Step 4: Run** the test file → PASS. Then run the whole `npx vitest run tests/integration` → all pass.
- [ ] **Step 5: Commit** with message `feat(db): mission audience column, table and wave filters`.

### Task 2: Assignment logic in TS

**Files:**
- Modify: `src/lib/missions/assign.ts`, `src/lib/missions/phase.ts`
- Test: `tests/unit/assign.test.ts`, `tests/integration/audience-assign.test.ts`

**Interfaces:**
- Consumes: Task 1 schema.
- Produces:
  - `pickIndividualMissions(poolIds, playerIds, perPlayer, rng, existingUsage?, isEligible?: (missionId: number, playerId: string) => boolean)`. When `isEligible` is omitted, behaviour is unchanged.
  - In `phase.ts`, internal: `loadAudiences(admin): Promise<Map<number, { audience: "except" | "only"; userIds: Set<string> }>>`, covering missions whose audience is not `all`.

Steps:

- [ ] **Step 1: Write failing unit tests** in `assign.test.ts`.
  - `isEligible filters per player`: pool [1, 2, 3], perPlayer 2, player "b" ineligible for 1. Every pick for "b" excludes 1.
  - `player eligible for fewer missions than perPlayer gets fewer`: "b" eligible only for 3, so it gets `[3]`.
- [ ] **Step 2: Write failing integration tests** in `audience-assign.test.ts`. They use `startMissionsPhase` and `assignLateJoiner` from `@/lib/missions/phase`.
  - `start: except mission never assigned to excluded guest`.
    - Setup: `individual_per_player` = 2; 2 individual missions, one `except` [A]; guests A and B.
    - Expect: A lacks the excluded mission; B has both.
  - `start: only mission assigned to all chosen, not in random pool, on top of N`.
    - Setup: per_player = 1; missions M1 `all` and M2 `only` [A].
    - Expect: A has M1 and M2; B has M1 only.
  - `start: group except/only filters teams` (same expectation as the SQL group test, through `startMissionsPhase`).
  - `late joiner chosen in only mission gets it; excluded late joiner does not get released all-wave mission`.
  - `only mission with empty list assigns nothing`.
- [ ] **Step 3: Run** both files → FAIL.
- [ ] **Step 4: Implement.**
  - `assign.ts`: in the per-player loop, filter `ordered` by `isEligible` before `slice`.
  - `phase.ts` changes:
    - `individualPool` excludes `audience = 'only'`.
    - `startMissionsPhase` and `assignLateJoiner` pass `isEligible` built from `loadAudiences` (`except` → not in set).
    - New `ensureOnlyAssignments(admin, onlyUserId?)` inserts `(mission, user)` for non-wave individual `only` missions × chosen checked-in guests. Call it in both functions next to `ensureSpecificAssignments`.
    - `ensureGroupAssignments` filters each `(group, mission)` pair using the group's members and `loadAudiences`.
    - `ensureReleasedWaveAssignments` skips missions the user is excluded from. For `only` missions, it includes the user only if chosen.
- [ ] **Step 5: Run** both files → PASS. Then `npx vitest run` (all unit and integration) → all pass.
- [ ] **Step 6: Commit** with message `feat: apply mission audience to assignments`.

### Task 3: Host subpage "Chi riceve cosa"

**Files:**
- Create:
  - `src/lib/missions/audience.ts`
  - `src/app/host/missions/audience/page.tsx`
  - `src/components/host/AudienceCard.tsx`
- Modify:
  - `src/app/host/actions.ts` (add `setMissionAudience`)
  - `src/app/host/missions/page.tsx` (add a link "Chi riceve cosa →" under the title)
- Test: `tests/unit/audience-label.test.ts`, `tests/integration/audience-assign.test.ts` (append)

**Interfaces:**
- Produces (`audience.ts`):
  - `type Audience = "all" | "except" | "only"`
  - `setMissionAudienceCore(supabase: SupabaseClient, input: { missionId: number; audience: Audience; userIds: string[] }): Promise<{ ok: true } | { ok: false; error: "invalid" | "not_found" }>`. It:
    - rejects a bad audience, a non-integer id or non-UUID user ids, returning `invalid`;
    - returns `not_found` for an unknown mission or one that is not individual/group;
    - updates `missions.audience`;
    - replaces that mission's `mission_audience` rows (delete, then insert; with `all` it only deletes).
  - `audienceLabel(audience: Audience, names: string[]): string | null`:
    - `all` → `null`;
    - `only` → `"Solo: " + names.join(", ")`, or the warning copy when empty;
    - `except` → `"Esclusi: " + names.length`.
- Action: `setMissionAudience(input)` in `actions.ts`. It calls `requireHostForAction()`, runs the core with the host's `supabase` client (RLS allows the host), then revalidates `/host/missions/audience` and returns the result.

Steps:

- [ ] **Step 1: Write failing tests.**
  - Unit, `audienceLabel` cases:
    - `("all", ["x"])` → `null`;
    - `("only", ["Marco", "Giulia"])` → `"Solo: Marco, Giulia"`;
    - `("only", [])` → `"Nessuno selezionato: questa missione non arriverà a nessuno"`;
    - `("except", ["a", "b"])` → `"Esclusi: 2"`.
  - Integration:
    - `setMissionAudienceCore` replaces the list (set `only` [A, B], then `only` [B], and the rows equal [B]);
    - `all` clears the rows;
    - a specific mission gives `not_found`;
    - audience `"x"` gives `invalid`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `audience.ts` and the action.
- [ ] **Step 4: Build the page.**
  - Follow the `src/app/host/missions/page.tsx` pattern: Suspense, `requireHost`.
  - It loads active individual and group missions with `audience`, `wave_id` and `kind`, ordered by kind then id. It also loads the `mission_audience` rows, the non-host guests (`id, display_name`, ordered by name) and wave names.
  - Render one `AudienceCard` per mission.
- [ ] **Step 5: Build `AudienceCard`** (client component). It shows:
  - title, kind label ("Individuale" / "Di gruppo") and wave name if any;
  - the `audienceLabel` line (the warning shown in red);
  - three radio buttons;
  - for `except`/`only`, a checkbox list of guests;
  - a "Salva" button calling `setMissionAudience`, then `router.refresh()`, with an inline error on failure.
- [ ] **Step 6: Verify.** `npx tsc --noEmit` (run `npx next build` first if route types are missing), `npm run lint`, `npx vitest run` → all clean and passing.
- [ ] **Step 7: Commit** with message `feat(host): Chi riceve cosa page for mission audience`.

### Task 4: Ship

- [ ] Apply the migration with `npx supabase db push --remote` and confirm 0012 is listed.
- [ ] Run `git push origin main`, then check that the Vercel deploy is Ready.
