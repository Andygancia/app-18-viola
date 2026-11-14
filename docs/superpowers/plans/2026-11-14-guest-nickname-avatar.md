# Guest Nickname & Avatar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Guests choose a nickname (required) and an optional profile photo at first access. Guest-facing screens show the nickname; the host dashboard shows "Name (nickname)".

**Architecture:**
- **Data:** new columns on `profiles`, a private `avatars` bucket and a redefined `leaderboard()` RPC (migration 0014).
- **Guest side:** the guest home page renders a setup screen while `nickname` is null; a "Il tuo profilo" box lets the guest change nickname and photo later.
- **Host side:** host pages use one label helper; the Invitati page gains moderation actions. Reset and archive are extended.

**Tech Stack:** Next.js 16 App Router (server actions, `cacheComponents`), Supabase Postgres + RLS + Storage, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-14-guest-nickname-avatar-design.md`

## Global Constraints

- **Nickname rules:**
  - trimmed, 2–20 characters;
  - unique among profiles, case-insensitive;
  - when taken, the error copy is "Questo soprannome è già preso";
  - when the length is invalid, the error copy is "Il soprannome deve avere da 2 a 20 caratteri".
- **Unchanged fields:** `display_name` is the real name, used for login checks. Guests can no longer update it.
- **Labels:**
  - guest-facing screens (home greeting, leaderboard on `/leaderboard` and `/host/leaderboard`, teammates) show the nickname, falling back to `display_name` if null;
  - host dashboard pages show `guestLabel(display_name, nickname)`, which is `"Marco Rossi (Pippo)"`, or `"Marco Rossi"` when there is no nickname.
- **Bucket `avatars`:**
  - private, `image/jpeg` only, 2 MB limit;
  - path `<user_id>/<uuid>.jpg`;
  - any authenticated user may read;
  - a user may insert, update or delete only their own folder; the host may delete any avatar.
  - URLs are always signed, never public.
- **Photo:** square center crop, 512 px, JPEG, done client-side.
- **Setup screen copy:**
  - title "Come vuoi farti chiamare?";
  - nickname field label "Soprannome";
  - photo button "Aggiungi una foto (facoltativa)";
  - submit "Continua".
- **Profile box:** title "Il tuo profilo".
- **Host moderation buttons:** "Togli soprannome" and "Togli foto".
- **Passkey:** the userName/displayName shown by the OS stays `display_name`.
- **Command prefix:** `export PATH="$HOME/.local/node/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"; export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"`
- **Local migrations:** `npx supabase migration up` (never `--remote`/`--linked` before Task 5).
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

- **Two guests submit the same nickname with different case** ("pippo" / "Pippo"): the second gets the "già preso" message, not a crash. Tested in Task 2.
- **Guest saves the profile without a photo, then adds one later:** the old avatar file is removed when replaced. Tested in Task 2.
- **Host clears a nickname:** the guest sees the setup screen again and the leaderboard falls back to `display_name`. Tested in Tasks 2 and 4.
- **A guest tries to write another guest's avatar folder or change `display_name`:** refused by RLS. Tested in Task 1.
- **Reset serata:** removes all avatar files as well as proof files. Tested in Task 4.

---

### Task 1: Migration 0014 (columns, grants, bucket, leaderboard)

**Files:**
- Create: `supabase/migrations/0014_guest_profile.sql`
- Test: `tests/integration/guest-profile-sql.test.ts`

**Interfaces:**
- Produces:
  - `profiles.nickname text null check (nickname is null or char_length(btrim(nickname)) between 2 and 20)`;
  - unique index `profiles_nickname_lower_idx on profiles (lower(btrim(nickname)))`;
  - `profiles.avatar_path text null`;
  - column grants: revoke update on profiles from authenticated, then `grant update (rules_accepted_at, nickname, avatar_path)`. The existing `profiles_update_own` policy keeps the row restriction;
  - `saved_evening_guests.nickname text null`;
  - bucket `avatars` plus 4 storage policies, per Global Constraints;
  - `leaderboard()` returns `(user_id uuid, display_name text, nickname text, avatar_path text, points int, completed int)`. Drop and recreate it, keeping the same body, ordering and grants.

Steps:

- [ ] **Step 1: Write failing tests:**
  - `guest can set own nickname and avatar_path`;
  - `guest cannot update display_name` (update error, or 0 rows changed with the value unchanged);
  - `nickname unique case-insensitive` (second update gets error code `23505`);
  - `nickname length check` (`"a"` is rejected with `23514`);
  - `guest can upload to own avatars folder, cannot upload to another guest's folder, can read another guest's avatar`;
  - `leaderboard returns nickname and avatar_path` (with `leaderboard_visible` true).
- [ ] **Step 2: Run** `npm run test:int -- tests/integration/guest-profile-sql.test.ts`. Expected: FAIL.
- [ ] **Step 3: Write the migration and apply it locally.** Also update `tests/integration/helpers.ts` if the truncate or seed needs it (storage objects are not truncated; tests clean up their own files).
- [ ] **Step 4: Run** the file, then the full `npm run test:int`. Expected: all pass. Fix any existing test that relied on guests updating `display_name`. Check with `grep -rn "display_name" tests`.
- [ ] **Step 5: Commit** with message `feat(db): guest nickname, avatar bucket, leaderboard fields`.

### Task 2: Guest setup screen and profile box

**Files:**
- Create:
  - `src/lib/profile/nickname.ts`
  - `src/lib/profile/save.ts`
  - `src/components/guest/ProfileSetup.tsx`
- Modify:
  - `src/lib/images/compress.ts` (add `compressAvatar`)
  - `src/app/home/actions.ts` (add `saveProfile`)
  - `src/app/home/page.tsx`
- Test: `tests/unit/nickname.test.ts`, `tests/integration/guest-profile.test.ts`

**Interfaces:**
- Consumes: Task 1 columns and bucket.
- Produces:
  - `normalizeNickname(raw: string): string` (trim, collapse inner whitespace);
  - `validateNickname(raw: string): { ok: true; value: string } | { ok: false; error: "length" }`;
  - `saveProfileCore(supabase: SupabaseClient, userId: string, input: { nickname: string; avatarPath?: string | null }): Promise<{ ok: true } | { ok: false; error: "length" | "taken" | "invalid_path" }>`. It:
    - uses the guest's own client;
    - requires `avatarPath` to match `^<userId>/[0-9a-f-]{36}\.jpg$`, or be null (remove), or be undefined (keep);
    - maps `23505` to `taken`;
    - when the avatar is replaced or removed, deletes the previous file from `avatars`;
  - `compressAvatar(file: File): Promise<Blob>`, which center-crops a square, resizes to 512, outputs JPEG at quality 0.85, and reuses the canvas helpers in compress.ts;
  - `saveProfile(input)` server action in `src/app/home/actions.ts`, which gets the authenticated user, calls the core, then `revalidatePath("/home")` and `revalidatePath("/leaderboard")`.

Steps:

- [ ] **Step 1: Write failing tests.**
  - Unit:
    - `validateNickname("  Pippo  ")` → `{ ok: true, value: "Pippo" }`;
    - `"a"` → `length`;
    - 21 characters → `length`;
    - `normalizeNickname("Pi   ppo")` → `"Pi ppo"`.
  - Integration:
    - `saveProfileCore` saves the nickname;
    - `"pippo"` after another guest took `"Pippo"` → `taken`;
    - a path in another user's folder → `invalid_path`;
    - replacing the avatar deletes the old file (list the folder);
    - `avatarPath: null` removes the file and sets the column to null.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** `nickname.ts`, `save.ts`, `compressAvatar` and the action.
- [ ] **Step 4: Build `ProfileSetup`** (client component; props `initialNickname: string | null`, `avatarUrl: string | null`, `mode: "setup" | "edit"`).
  - It shows the round preview (initial letter when there is no photo), the nickname input, and the photo picker (`accept="image/*"`, no `capture`). In edit mode it also shows a "Togli foto" control.
  - On submit:
    - compress;
    - upload to `avatars/<uid>/<uuid>.jpg` with the browser client;
    - call `saveProfile`;
    - show inline errors using the Global Constraints copy;
    - call `router.refresh()`.
  - Use the setup copy in setup mode, and title "Il tuo profilo" with a "Salva" button in edit mode.
- [ ] **Step 5: Change `home/page.tsx`.**
  - Select `nickname, avatar_path` as well.
  - If not host and `nickname` is null, render only `<ProfileSetup mode="setup" …/>`. Do this before the rules gate.
  - Otherwise greet with "Ciao {nickname ?? display_name}!" and render `<ProfileSetup mode="edit" …/>` in a section near the bottom.
  - Get the avatar's signed URL with `createSignedUrl(path, 3600)`.
- [ ] **Step 6: Verify:** `npx tsc --noEmit` (build first if route types are missing), `npm run lint`, then the full unit and integration suites.
- [ ] **Step 7: Commit** with message `feat(guest): nickname and profile photo setup`.

### Task 3: Nicknames and avatars on guest-facing lists

**Files:**
- Create: `src/lib/profile/avatars.ts`, `src/components/Avatar.tsx`
- Modify:
  - `src/lib/leaderboard.ts`
  - `src/components/LeaderboardView.tsx`
  - `src/app/leaderboard/page.tsx`
  - `src/app/host/leaderboard/page.tsx`
  - `src/lib/missions/load.ts` (teammates)
- Test: `tests/integration/guest-profile.test.ts` (append), `tests/unit/` for any pure helper

**Interfaces:**
- Produces:
  - `signAvatarUrls(client: SupabaseClient, paths: (string | null)[]): Promise<Map<string, string>>`, a single `createSignedUrls` call (3600 s) that skips nulls;
  - `LeaderboardRow` gains `nickname: string | null; avatar_path: string | null; avatar_url?: string | null`;
  - `publicName(row: { display_name: string; nickname: string | null }): string`, which returns the nickname or `display_name`;
  - `<Avatar url={string | null} name={string} size="sm" | "lg" />`, a round image or the initial letter.
- Changes:
  - **Leaderboard:** `LeaderboardView` shows the Avatar plus `publicName` on both leaderboard pages.
  - **Teammates:** the teammates list in load.ts uses the nickname, with `display_name` as fallback.

Steps:

- [ ] **Step 1: Write a failing integration test:** `signAvatarUrls returns a signed URL for each non-null path` (upload a file, sign it, `fetch` returns 200).
- [ ] **Step 2: Implement** the helper, Avatar, the leaderboard changes and the teammates change.
- [ ] **Step 3: Verify:** tsc, lint, unit and integration suites. Update existing leaderboard and teammates tests to the new shape.
- [ ] **Step 4: Commit** with message `feat: nicknames and avatars on leaderboard and teams`.

### Task 4: Host labels, moderation, reset and archive

**Files:**
- Create: `src/lib/profile/label.ts`
- Modify:
  - `src/lib/guests/manage.ts`, adding `clearGuestNicknameCore` and `clearGuestAvatarCore`
  - `src/app/host/actions.ts`
  - `src/app/host/guests/page.tsx` and its guest admin component
  - host pages listed in the spec: `songs`, `photos`, `review`, `missions`, `missions/audience`, `evenings/[id]`, plus `MissionForm` and `src/lib/songs.ts`
  - `src/lib/evenings/reset.ts`
  - `src/lib/evenings/save.ts`
- Test: `tests/unit/label.test.ts`, `tests/integration/guest-profile.test.ts` (append), `tests/integration/reset.test.ts`, `tests/integration/evenings.test.ts`

**Interfaces:**
- Produces:
  - `guestLabel(displayName: string, nickname: string | null): string`;
  - `clearGuestNicknameCore(admin, userId): Promise<void>`, which sets `nickname` to null;
  - `clearGuestAvatarCore(admin, userId): Promise<void>`, which removes the file and sets `avatar_path` to null;
  - host actions `clearGuestNickname(id)` and `clearGuestAvatar(id)`, which call `requireHostForAction()`, validate the UUID and revalidate `/host` (layout), `/home` and `/leaderboard`.
- Changes:
  - **Reset:** `resetEveningCore` also empties the `avatars` bucket. Generalize the existing proofs emptying into `emptyBucket(admin, bucket)`. The return shape is unchanged; `photosRemoved` counts proofs only.
  - **Archive:** `saveEveningCore` stores `nickname`, and the archive page shows `guestLabel`.

Steps:

- [ ] **Step 1: Write failing tests:**
  - unit `guestLabel("Marco Rossi","Pippo")` → `"Marco Rossi (Pippo)"`;
  - unit `guestLabel("Marco Rossi",null)` → `"Marco Rossi"`;
  - integration: clearing a nickname nulls it;
  - integration: clearing an avatar removes the file;
  - integration: reset removes avatar files;
  - integration: a saved evening stores the nickname.
- [ ] **Step 2: Implement** the label helper, the moderation cores and actions, the Invitati page (label plus the two buttons, shown only when there is something to clear, each behind `confirm()`), the host label swaps, reset and archive.
- [ ] **Step 3: Verify:** tsc, lint, unit and integration suites, and `npx next build`.
- [ ] **Step 4: Commit** with message `feat(host): guest labels with nickname, moderation, reset and archive`.

### Task 6: Proofs survive guest deletion (migration 0015)

**Files:**
- Create: `supabase/migrations/0015_keep_proofs.sql`
- Modify:
  - `src/lib/guests/manage.ts` (`deleteGuestCore` also removes the guest's avatar file)
  - `src/app/host/photos/page.tsx`
  - `src/app/host/review/page.tsx`
- Test: `tests/integration/keep-proofs.test.ts`

**Interfaces:**
- Produces, in 0015:
  - `submissions.submitted_by` becomes nullable, with FK `on delete set null`;
  - `submissions.assignment_id` becomes nullable, with FK `on delete set null`;
  - new nullable columns `submissions.mission_title text` and `submissions.author_label text`;
  - trigger `before delete on public.profiles for each row`, which runs a security definer function that, for every submission where `submitted_by = old.id` or whose assignment has `user_id = old.id`:
    - sets `author_label` to `display_name || coalesce(' (' || nickname || ')', '')`;
    - sets `mission_title` to the mission title;
    - only fills columns that are still null.
- Recreate the FKs by looking up their actual constraint names; do not guess them.

Expected behaviour after a guest is deleted:
- **Individual proofs:** the assignment is deleted (it still cascades), so the submission keeps its photo with `assignment_id` null. Its points disappear because the leaderboard joins through assignments.
- **Group proofs:** the submission keeps its assignment with `submitted_by` null, and the team keeps its points.
- **Storage:** proof files are never touched.
- **Avatar:** the guest's avatar file is removed by `deleteGuestCore`, using the admin client and only inside `<id>/`.

Page changes:
- **Photos page:** must list orphaned submissions too. Use left joins and fall back to `mission_title` / `author_label` when the joined data is null.
- **Review page:** hides submissions whose `assignment_id` is null.
- **Trash:** `deleteProofCore` keeps working by submission id.
- **Reset serata:** unchanged; it deletes all submissions and empties both buckets.

Steps:

- [ ] **Step 1: Write failing integration tests:**
  - `deleting a guest keeps their individual proof row and file, with snapshot title and label, and removes their points`;
  - `deleting a guest keeps a group proof they submitted and the team keeps the points`;
  - `deleting a guest removes their avatar file`;
  - `deleteProofCore deletes an orphaned proof and its file`.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Write the migration** and apply it locally. Then implement the `deleteGuestCore` and page changes.
- [ ] **Step 4: Verify:** run the full unit and integration suites, tsc, lint and next build. Fix any existing test that assumed cascading deletes.
- [ ] **Step 5: Commit** with message `feat: proofs survive guest deletion`.

### Task 5: Ship

- [ ] Run `npx supabase db push --remote --dry-run`; only 0014 and 0015 should be listed. Then run it with `--yes`, with the user's approval for this step, and confirm the columns and bucket exist with a read-only query.
- [ ] Merge to main, `git push origin main`, and check that the Vercel deploy is Ready.
