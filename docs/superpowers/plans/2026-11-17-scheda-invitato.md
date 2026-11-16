# Guest Detail Page ("scheda invitato") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tapping a guest row in the host Invitati table opens `/host/guests/[id]`. The page shows everything about that guest and lets the host act on it, including moving the guest to another team, which is allowed only in the arrival phase.

**Architecture:**
- **One server-side loader** (`src/lib/guests/detail.ts`) gathers all the data with the service role after the host check, in parallel.
- **One new core** (`moveGuestToGroupCore`) and a host action handle the team move.
- **The page** is composed of small host-style sections. Where possible, the actions reuse the existing host server actions and components.

**Tech Stack:** Next.js 16.4.6 (App Router, cacheComponents, typed PageProps, server actions), Supabase, Tailwind 4, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-17-scheda-invitato-design.md`

## Global Constraints

- **Route:** `src/app/host/guests/[id]/page.tsx`.
  - It is host-only via `requireHost()`, the same as the other host pages.
  - Non-guest targets (host, access user) or unknown or invalid ids → `notFound()`.
  - The UUID is validated with the same `UUID_RE` pattern as `src/app/host/actions.ts`.
  - Dynamic reads go inside `<Suspense>`, following the existing host pages under cacheComponents.
- **Copy (Italian, exact):**
  - **Back link:** `← Invitati`.
  - **Section titles:** `Profilo`, `Punti`, `Squadra`, `Missioni`, `Foto`, `Navetta`, `Canzoni`.
  - **Profile labels:**
    - arrival: `Arrivato alle {dd/mm hh:mm}` / `Non ancora arrivato`;
    - rules: `Regole lette` / `Regole non lette`;
    - account: `Account attivo` / `Account disabilitato`;
    - Face ID: `Face ID attivo` / `Face ID non attivo`;
    - phone notifications: `Notifiche attive` / `Notifiche non attive`.
  - **Points:** `{n} punti · {k}° in classifica`, and the breakdown `Missioni {m} · Bonus {b}`.
  - **Team:**
    - `Nessuna squadra` when the guest has no team;
    - button `Sposta in un'altra squadra` with a select of the existing teams (by name, excluding the current one) and a `Sposta` button;
    - outside arrival, the text `Le squadre si cambiano solo prima del gioco.`
  - **Mission status labels:** `Da fare`, `In attesa`, `Approvata`, `Rifiutata`, `Scaduta`. Map them from the existing `MissionStatus`, choosing the closest label when there are more states.
  - **Empty states:** `Nessuna missione.`, `Nessuna foto.`, `Nessuna canzone.`, `Nessun bonus.`
  - **Bonus form:** `Dai bonus`, a points input (1–1000) and the button `Assegna`.
  - **Shuttle:** reuse the copy of the Navetta card (`Andata`, `Ritorno`, `Segna salito`/`Annulla salito`, `Salito`, `—`).
  - **Songs:** `title — artist` (artist omitted if empty) and `(suonata)` when played.
- **Data rules:**
  - Missions come from the existing `loadMissions(adminClient, userId)` (`src/lib/missions/load.ts`), which already filters to the guest's own and team missions.
  - Photos: every submission with `submitted_by = userId` and a `photo_path`, newest first, with signed URLs (bucket `proofs`, TTL 3600 s, via `createSignedUrls`).
  - Points: the total and rank come from the `leaderboard` RPC called with the host's own client (hosts can always read it). The bonus sum comes from `bonus_points`; mission points = total − bonus sum.
  - Team: from `group_members` and `groups`, giving the name and the teammates' labels (`guestLabel`).
  - Face ID: `passkeys` count > 0. Notifications: `push_subscriptions` count > 0.
  - Shuttle: from the profile columns plus the effective trip from `loadShuttleCore`.
  - Songs: `song_requests` for the user, newest first.
- **Team move rule (`moveGuestToGroupCore`):** allowed only when `event_settings.phase = 'arrival'`.
  - The target group must exist.
  - The guest must be eligible (`role = 'guest'`, not host, not disabled).
  - It deletes the guest's existing `group_members` row (if any) and inserts the new one. It must not leave the guest in two groups, even on a retry.
  - Errors: `not_allowed` for the wrong phase, `not_found` for a missing group or ineligible guest, `null` on success.
- **Actions:**
  - New host actions follow `src/app/host/actions.ts`: `requireHostForAction()` first, input validation (`UUID_RE`, integer ids), `createAdminClient()`, then `revalidatePath("/host", "layout")`.
  - Reuse the existing actions (`updateGuest`, `deleteGuest`, `setUserDisabled`, `clearGuestNickname`, `clearGuestAvatar`, `setCheckedIn`, `reviewSubmission`, `deleteProof`, `awardBonus`, `revokeBonus`, `setGuestShuttle`, `setBackBoardedByHost`) and the existing components (`GuestActions`, `ReviewButtons`, the PhotoGallery viewer if it fits) rather than duplicating logic.
  - After `deleteGuest` from the detail page, navigate to `/host/guests`.
- **Table:**
  - In `src/app/host/guests/page.tsx` the guest name becomes a `<Link href="/host/guests/{id}">`.
  - The whole row is clickable through a small client wrapper that navigates on click, unless the click target is inside a button, link, input, select or label.
  - Host and access rows are not clickable.
- **Look:** host style (white cards, zinc borders and text, `rounded-xl`/`rounded-2xl`), readable at 375 px. Use `font-sans`/`font-mono` as on the other host pages; the VV18 guest fonts stay guest-only.
- **No DB migration expected.** If one turns out to be needed, stop and report NEEDS_CONTEXT.
- **Never run `next start` in this checkout.** Running `npx next build` in the main checkout is allowed; if the permission system blocks it, report that.
- **Command prefix:** `export PATH="$HOME/.local/node/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"; export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"`
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

- **Invalid or foreign ids:** a guest id that does not exist, a host id or an access-user id → 404, and no data from other users leaks. Tested in Task 1.
- **Team move in the missions or finished phase:** rejected, nothing changes, and the UI shows the explanatory text. Tested in Task 1.
- **Team move retried twice:** the guest ends up in exactly one group. Tested in Task 1.
- **Clicking a button inside a table row:** it performs the button's action and does not navigate. Checked in Task 2.
- **Deleting the guest from the detail page:** the host lands back on Invitati with no error page. Checked in Task 3.

---

### Task 1: Loader and team-move core

**Files:**
- Create:
  - `src/lib/guests/detail.ts`
  - `src/lib/guests/move-group.ts`
- Test:
  - `tests/integration/guest-detail.test.ts`
  - `tests/unit/guest-detail.test.ts` (pure helpers, e.g. the status-label mapping and the points breakdown)

**Interfaces:**
- `type GuestDetail` is the data the page needs. The implementer defines it and documents its fields. It covers:
  - profile fields, PIN, arrival, rules, disabled;
  - `faceId: boolean`, `pushEnabled: boolean`;
  - `points: { total; missions; bonus; rank: number | null }`;
  - `bonuses: { id; points; created_at }[]`;
  - `team: { id; name; teammates: string[] } | null`;
  - `groups: { id; name }[]`, all teams, for the move select;
  - `phase`;
  - `missions: MissionData`;
  - `photos: { submissionId; url; status; created_at; missionTitle }[]`;
  - `shuttle: { out; back; boarded; trip: ShuttleTrip }`;
  - `songs: { id; title; artist; played }[]`.
- `loadGuestDetail(admin: SupabaseClient, hostClient: SupabaseClient, userId: string): Promise<GuestDetail | null>` returns null for unknown or non-guest ids.
- `missionStatusLabel(status: MissionStatus): "Da fare" | "In attesa" | "Approvata" | "Rifiutata" | "Scaduta"`
- `moveGuestToGroupCore(admin, userId: string, groupId: number): Promise<{ error: "not_allowed" | "not_found" | null }>`

- [ ] **Step 1: Write the failing tests.**
  - **Integration:**
    - `loadGuestDetail` for a guest with an approved individual mission, a pending one with a photo, a bonus, a team and a song returns the expected sections, with the total equal to missions + bonus and the photo URL signed;
    - it returns null for a host id, an access-user id and an unknown id;
    - `moveGuestToGroupCore`: in the arrival phase it moves the guest (old membership gone, new present), and a second identical call still leaves exactly one membership;
    - in the missions phase it returns `not_allowed` and nothing changes;
    - a missing group returns `not_found`, and a disabled guest returns `not_found`.
  - **Unit:** `missionStatusLabel` covers every `MissionStatus` value.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run the new tests, `npm run test:int` in full (re-run waves or notifications alone if they flake), `npm test`, tsc and lint.
- [ ] **Step 5: Commit** with message `feat(host): guest detail loader and team move`.

### Task 2: Detail page (read-only sections) and clickable rows

**Files:**
- Create:
  - `src/app/host/guests/[id]/page.tsx`
  - section components under `src/components/host/guest-detail/` (one file per section, or a few)
  - `src/components/host/ClickableRow.tsx`
- Modify: `src/app/host/guests/page.tsx` (link the names, wrap the guest rows)

**Interfaces:** consumes `loadGuestDetail` and `missionStatusLabel`.

- [ ] **Step 1: Build the page** with all seven sections, read-only, exact copy, and the empty states.
  - Missions are grouped by kind: `Individuali`, `Speciali`, `Di squadra`.
  - Photos show as a responsive grid of thumbnails; tapping one opens it larger (reuse the PhotoGallery viewer if practical, otherwise a simple full-screen overlay).
- [ ] **Step 2: Make the table rows clickable** following the Global Constraints.
- [ ] **Step 3: Verify.**
  - Run tsc, lint, `npm test` and `npx next build`.
  - In the browser at :3000 (another session's dev server; don't start or kill it), as a local host:
    - open a guest from the table by tapping the row, and check that the row's own buttons still work without navigating;
    - check the sections at 1280 px and 375 px;
    - check that an invalid id gives a 404.
- [ ] **Step 4: Commit** with message `feat(host): guest detail page`.

### Task 3: Actions on the detail page

**Files:**
- Modify:
  - the detail page and its section components
  - `src/app/host/actions.ts` (add `moveGuestToGroup(userId: string, groupId: number): Promise<{ error: string | null }>`, mapping `not_allowed` → `Le squadre si cambiano solo prima del gioco.` and `not_found` → `Squadra o invitato non trovati.`)

- [ ] **Step 1: Wire the actions** listed in the spec into their sections, reusing the existing actions and components. Requirements:
  - pending states, inline errors, and copy as specified;
  - the team move UI appears only when the phase is `arrival` and at least one other team exists;
  - after `deleteGuest`, navigate to `/host/guests`.
- [ ] **Step 2: Verify.**
  - Run tsc, lint, `npm test` and `npx next build`.
  - In the browser as a local host:
    - edit the name and PIN;
    - toggle presence;
    - give and revoke a bonus;
    - approve a pending proof (create one locally via the service role if needed);
    - delete a photo;
    - tick the shuttle boxes.
  - Team move:
    - in the arrival phase, create two teams locally via the service role if none exist, move the guest, and check the team section updates;
    - in the missions phase, check that the button is hidden and the text is shown.
  - Delete a throwaway guest from its page, and check that you land on Invitati.
  - Restore the local phase and data afterwards.
- [ ] **Step 3: Commit** with message `feat(host): actions on the guest detail page`.

### Task 4: Ship

- [ ] After the user approves: merge to main and push (no migration expected).
