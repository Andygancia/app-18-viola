# /votazione Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A mission whose title/description contains `/votazione` is decided by a vote of the other present guests instead of a proof (duel: who won; normal: passed yes/no).

**Architecture:** "Fatto! Fate votare" calls `start_vote` which inserts a photo-less submission with new status `voting` (both assignments for a duel) plus a `polls` row and a snapshot of eligible voters in `poll_voters`. Votes go through `cast_vote`; `private.close_poll` turns the submissions into `approved`/`rejected` (or `pending` on tie/no votes → host Revisione). Leaderboard, my_points, duel_winner keep reading `approved` and are untouched.

**Tech Stack:** Next.js 16 (app router, server actions), Supabase Postgres (plpgsql, RLS, pg_cron, realtime), Vitest (unit + integration against local Supabase), Tailwind (`vv-*`/`hv-*` tokens).

**Spec:** `docs/superpowers/specs/2026-11-20-votazione-design.md`

## Global Constraints

- Token: `/votazione`, case-insensitive, in title or description; hidden from the text shown to guests.
- Vote window: **2 minutes** from start (`vote_closes_at = now() + interval '2 minutes'`), closes earlier when every eligible voter answered (vote or "Non ho visto").
- Eligible voters: `private.plan_present(id)` AND `back_boarded_at is null`, excluding the assignment's user, the duel partner, and every member of the assignment's group.
- Result: majority of votes cast; tie or zero votes → `pending` (host decides). Final: no new submission ever on a vote-mission assignment (or its duel pair) once one exists, whatever its status.
- Vote open when the mission expires or phase leaves `missions`: closes normally, result counts.
- Missions without `/votazione` must behave exactly as today (duel "first proof wins", auto_approve, Revisione).
- All UI copy in Italian. Inputs 16px (host `hv-input`). Migrations numbered from `0037`.
- Publish only with the user's explicit OK: migrations to prod **before** `git push origin main`.

## Review Focus

- Zero eligible voters at start (everyone else absent/on shuttle) → poll closes immediately as `pending`, host decides; no pop-up sent. Test in Task 2.
- Both duellists press "Fatto" at the same instant → exactly one poll; second gets `already`. Test in Task 1 (sequential double call) — the advisory lock `duel:<id>` serialises it.
- A guest inserting into `submissions` directly via the API for a vote mission → rejected (`vote_mission`). Test in Task 1.
- Guest opens the app after the window ended but before cron ran → `open_votes()` closes due polls first and returns nothing for them. Test in Task 2.
- Host deletes the proof / Reset serata while a vote is open → polls cascade away, no orphan pop-up. Test in Task 2 (reset).

---

### Task 1: Migration 0037 — vote missions, polls, start_vote

**Files:**
- Create: `supabase/migrations/0037_votazione.sql`
- Test: `tests/integration/vote-sql.test.ts`

**Interfaces:**
- Produces (SQL):
  - `missions.vote boolean generated always as (coalesce(title,'') ~* '/votazione' or coalesce(description,'') ~* '/votazione') stored`
  - `submissions.status` check adds `'voting'`; unique index `submissions_one_active_per_assignment` recreated over `('pending','approved','voting')`.
  - `public.polls (id bigint identity pk, submission_id uuid not null references submissions on delete cascade, assignment_id bigint not null references assignments on delete cascade /* presser */, other_assignment_id bigint null references assignments on delete cascade /* duel opponent */, closes_at timestamptz not null, closed_at timestamptz null, count_a int null, count_b int null, created_at timestamptz default now())` — `count_a` = Sì (normal) / votes for `assignment_id` (duel); `count_b` = No / votes for `other_assignment_id`.
  - `public.poll_voters (poll_id bigint references polls on delete cascade, user_id uuid references profiles on delete cascade, primary key (poll_id, user_id))`
  - `public.votes (poll_id bigint references polls on delete cascade, voter_id uuid references profiles on delete cascade, answer text not null check (answer in ('yes','no','pick','skip')), pick_assignment_id bigint null, created_at timestamptz default now(), primary key (poll_id, voter_id))`
  - RLS on the three tables: host all; no guest/anon access (guests go through RPCs).
  - `public.start_vote(p_assignment bigint) returns text` — `'ok' | 'not_yours' | 'not_vote' | 'already' | 'closed' | 'expired' | 'inactive'`. security definer; caller must own the assignment (user_id = auth.uid() or member of its group); phase `missions`; mission active and `vote`; not expired; no submission (any status) on the assignment or on any assignment of the same duel (lock `pg_advisory_xact_lock(hashtext('duel:'||duel_id))` for duels, `hashtext('vote:'||assignment)` otherwise). Sets `set_config('vv.vote_start','on',true)`, inserts the voting submission(s) (duel: one per assignment, `submitted_by` = each assignment's user), inserts poll + `poll_voters` snapshot, notifies voters via `notify_users(voters,'vote','Votazione!', <mission title>)`. If no voter: calls `private.close_poll` immediately (defined in Task 2 — in this task create it as a stub that sets `closed_at=now()` and the submissions to `pending`; Task 2 replaces it).
  - `set_submission_status()` redefined (copy of the latest version from 0027 + new branch first): if the mission has `vote` → when `current_setting('vv.vote_start', true) = 'on'` set `status='voting'`, `reviewed_at=null` and return; otherwise `raise exception 'vote_mission'`.
  - `notifications_kind_check` = full list from 0028 + `'vote'`.

- [ ] **Step 1: Write failing tests** in `tests/integration/vote-sql.test.ts` (helpers: `admin, createGuest, resetDb, sql`; build a duel like `tests/integration/duel.test.ts` `makeDuel`; set phase with `admin.from("event_settings").update({phase:"missions"}).eq("id",1)`):
  - `missions.vote` is true for title `"Braccio di ferro /VOTAZIONE"`, false without token.
  - `start_vote` on own normal vote assignment → `'ok'`; submission row has `status='voting'`, `photo_path null`; one poll with `closes_at - created_at` ≈ 120 s; `poll_voters` = present guests minus recipient (create 3 others: one present, one `checked_in:false`, one with `back_boarded_at` set → only the present one).
  - group mission: voters exclude every member of the group.
  - duel: A presses → both assignments have a `voting` submission, voters exclude A and B; B then presses → `'already'`.
  - second press by A → `'already'`; after admin sets the submission `rejected`, press again → `'already'` (no retry).
  - guest direct insert into `submissions` for the vote assignment → error message contains `vote_mission`.
  - start_vote by a guest not owning the assignment → `'not_yours'`; phase `arrival` → `'closed'`.
  - voters each get one `notifications` row with `kind='vote'`.
  - a non-vote mission submission still auto-approves per `auto_approve` (regression).
- [ ] **Step 2:** `npx supabase db reset` then `npm run test:int -- vote-sql` → FAIL (missing column/function).
- [ ] **Step 3:** Write `0037_votazione.sql` per Interfaces. `revoke all ... from public, anon` and `grant execute ... to authenticated` on `start_vote`; private functions revoked from everyone.
- [ ] **Step 4:** `npx supabase db reset && npm run test:int -- vote-sql duel missions` → PASS.
- [ ] **Step 5:** Commit `feat(db): /votazione missions, polls and start_vote`.

### Task 2: Migration 0038 — cast_vote, close_poll, cron, open_votes, host decision, result texts

**Files:**
- Create: `supabase/migrations/0038_votazione_close.sql`
- Test: `tests/integration/vote-sql.test.ts` (extend)

**Interfaces:**
- Consumes: Task 1 tables and `start_vote`.
- Produces (SQL):
  - `private.close_poll(p_poll bigint) returns void` — `select ... for update` on the poll; no-op if `closed_at` set. Counts votes (`skip` ignored). Normal: `count_a`=yes, `count_b`=no; a>b → presser submission `approved`, b>a → `rejected`, else `pending`. Duel: a = picks for `assignment_id`, b = picks for `other_assignment_id`; winner's submission `approved`, loser's `rejected`; tie/zero → both `pending`. Sets `reviewed_at=now()` on decided rows, `closed_at`, counts. On tie/zero notifies the involved users `notify_users(..., 'submission_reviewed', 'Pareggio', '<title> – decide l''host')`.
  - `public.cast_vote(p_poll bigint, p_answer text, p_pick bigint default null) returns text` — `'ok' | 'closed' | 'not_voter' | 'already' | 'invalid'`. Caller must be in `poll_voters`; poll open and `closes_at > now()` (else close it and return `'closed'`); duel polls accept `'pick'` with `p_pick` ∈ {assignment_id, other_assignment_id} or `'skip'`; normal polls accept `'yes'|'no'|'skip'`. After insert, if every `poll_voters` row has a vote → `close_poll`.
  - `public.close_due_polls() returns int` — closes every open poll with `closes_at <= now()`; `cron.schedule('close-due-polls', '* * * * *', 'select public.close_due_polls()')` (same guard pattern as 0020). service_role only.
  - `public.open_votes() returns table (poll_id bigint, is_duel boolean, mission_title text, mission_description text, subject_name text, a_assignment bigint, a_name text, b_assignment bigint, b_name text, random_person_name text, random_group_name text, closes_at timestamptz)` — volatile; first runs `close_due_polls()` logic for due polls, then returns open polls where caller is in `poll_voters` and has not voted. `subject_name`: team label (`coalesce(name,'Squadra '||id)`) for group assignments, else `coalesce(nickname, display_name)`. Duel: `a_*` = presser, `b_*` = opponent.
  - `public.decide_duel_vote(p_poll bigint, p_winner bigint) returns boolean` — host only; poll's submissions must be `pending`; winner `approved`, other `rejected`.
  - `notify_submission_reviewed()` redefined: for vote missions, texts are — normal approved `'Il pubblico ha deciso: superata ✓'`, normal rejected `'Il pubblico ha deciso: non superata'`, duel approved `'Hai vinto il duello! 🏆'`, duel rejected `'Duello perso'`; body = mission title. Non-vote missions unchanged (copy current body).

- [ ] **Step 1: Write failing tests:**
  - normal poll with 3 voters: yes, yes, no → closes as soon as the third answers; submission `approved`; `count_a=2,count_b=1`; recipient notification title `'Il pubblico ha deciso: superata ✓'`; `my_points` of recipient = mission points.
  - 1 yes 1 no 1 skip → `pending`, appears in a host query `status='pending'`.
  - duel: two picks for B, one for A → B's submission `approved`, A's `rejected`; `duel_status()` gives B `won`, A `lost`; leaderboard gives points to B only.
  - duel tie → both `pending`; `decide_duel_vote(poll, A)` as host → A approved, B rejected; as guest → error.
  - `cast_vote` twice → `'already'`; by recipient → `'not_voter'`; after `update polls set closes_at = now() - interval '1 second'` → `'closed'` and poll closed.
  - `open_votes()` for a voter lists the poll with names; after voting → empty; with `closes_at` in the past → empty and poll is closed (lazy close).
  - zero eligible voters → `start_vote` returns `'ok'` and the submission is already `pending`, no `vote` notification.
  - `close_due_polls()` closes an expired poll; phase set to `arrival` after start still closes normally.
  - `reset_evening()` leaves `polls`, `poll_voters`, `votes` empty.
- [ ] **Step 2:** `npx supabase db reset && npm run test:int -- vote-sql` → FAIL.
- [ ] **Step 3:** Write `0038_votazione_close.sql`.
- [ ] **Step 4:** `npx supabase db reset && npm run test:int` (whole suite) → PASS.
- [ ] **Step 5:** Commit `feat(db): vote casting, closing and host tie decision`.

### Task 3: TypeScript core — command, statuses, loading, actions

**Files:**
- Modify: `src/lib/missions/commands.ts`, `src/lib/missions/status.ts`, `src/lib/missions/load.ts`, `src/lib/missions/detail.ts`, `src/lib/missions/submit.ts`
- Create: `src/lib/missions/vote.ts`, `src/app/(guest)/vote-actions.ts` (server actions; place beside existing guest actions if a file already holds them)
- Test: `tests/unit/mission-commands.test.ts`, `tests/unit/mission-status.test.ts`, `tests/unit/mission-detail.test.ts`, `tests/integration/vote.test.ts`

**Interfaces:**
- Produces:
  - `MISSION_COMMANDS` gains `{ token: "/votazione", label: "Votazione", description: "Decidono gli altri invitati votando dalla loro app." }`; `resolveMissionCommands` removes `/votazione` (case-insensitive) and collapses doubled spaces/trims; `hasVoteCommand(text: string | null): boolean`.
  - `MissionStatus = "todo" | "pending" | "approved" | "rejected" | "voting"`.
  - `MissionCard` gains `vote: boolean` (from `missions.vote`).
  - `missionView`: `voting` → `"pending"`; vote mission `rejected` → `"archive"`. `MissionOutcome` gains `"non-superata"` (text `"Non superata"`) for vote missions rejected.
  - `vote.ts`: `type OpenVote = { pollId: number; isDuel: boolean; title: string; subject: string; options: { assignmentId: number; name: string }[]; closesAt: string }`; `startVoteCore(client, assignmentId: number): Promise<"ok"|"not_yours"|"not_vote"|"already"|"closed"|"expired"|"inactive"|"unknown">`; `castVoteCore(client, pollId: number, answer: "yes"|"no"|"skip"|{ pick: number }): Promise<"ok"|"closed"|"not_voter"|"already"|"invalid"|"unknown">`; `loadOpenVotes(client): Promise<OpenVote[]>` (resolves commands in title with `random_person_name`/`random_group_name`).
  - Server actions `startVote(assignmentId)`, `castVote(pollId, answer)`, `fetchOpenVotes()` using the user's server client; `startVote` revalidates guest mission paths like the existing proof action does.
  - `createSubmissionCore` maps `/vote_mission/` to error `"inactive"`-like new code `"vote_mission"` (add to `SubmissionError`).

- [ ] **Step 1: Failing unit tests:** `resolveMissionCommands("Sfida /votazione a braccio", …)` → `"Sfida a braccio"`; `hasVoteCommand("x /VOTAZIONE")` true; `deriveMissionStatus([{status:"voting",…}])` → `"voting"`; `missionView` voting → `"pending"`; vote+rejected → `"archive"` and outcome `"non-superata"`; non-vote rejected unchanged.
- [ ] **Step 2: Failing integration test** `tests/integration/vote.test.ts`: `loadMissions` returns `vote:true, status:"voting"` after `startVoteCore`; `loadOpenVotes` for another guest returns one vote with `subject` = recipient name and the token removed from `title`; duel → two `options`; `castVoteCore` → `"ok"`.
- [ ] **Step 3:** Run `npm test` and `npm run test:int -- vote` → FAIL.
- [ ] **Step 4:** Implement per Interfaces; add `vote` to the `missions(...)` select in `load.ts` and `"voting"` to its `Sub` status type.
- [ ] **Step 5:** `npm test && npm run test:int -- vote load-missions && npx tsc --noEmit` → PASS (fix any type fallout from the widened status union).
- [ ] **Step 6:** Commit `feat: /votazione command and vote core`.

### Task 4: Guest mission screen — "Fatto! Fate votare"

**Files:**
- Modify: `src/components/vv/MissionDetail.tsx`, `src/components/vv/MissionListVV.tsx` (badge/text for voting), `src/lib/missions/detail.ts` (OUTCOME_TEXT)
- Create: `src/components/vv/VoteStartButton.tsx`
- Test: `tests/unit/mission-detail.test.ts` (labels)

**Interfaces:**
- Consumes: `startVote` action, `MissionCard.vote`, status `"voting"`.

- [ ] **Step 1:** Failing unit test for label helper `pendingLabel(card): string` in `detail.ts`: voting → `"VOTAZIONE IN CORSO"`; vote+pending → `"PAREGGIO · DECIDE L'HOST"`; otherwise existing `"PROVA IN REVISIONE"` / `"PROVA DELLA SQUADRA IN REVISIONE"`.
- [ ] **Step 2:** `npm test -- mission-detail` → FAIL; implement; → PASS.
- [ ] **Step 3:** In `MissionDetail`, when `card.vote` render `VoteStartButton` instead of `ProofAction`: big primary button **"Fatto! Fate votare"**, subtitle "Gli altri invitati voteranno per 2 minuti"; confirm step ("Avete finito la sfida?" Sì / Annulla); on result `already` just `router.refresh()`; other errors shown inline in Italian ("Missione scaduta", "Missioni chiuse"). Pending banner uses `pendingLabel`.
- [ ] **Step 4:** Browser check with local dev server (restart it first): guest with a vote mission sees the button, presses, sees "VOTAZIONE IN CORSO". Screenshot.
- [ ] **Step 5:** Commit `feat(guest): start a vote from the mission screen`.

### Task 5: Guest vote pop-up

**Files:**
- Create: `src/components/vv/VoteOverlay.tsx`, `src/lib/vv/vote-queue.ts`
- Modify: `src/components/guest/NotificationListener.tsx` (kind `vote` → refresh open votes, no toast), `src/app/(guest)/layout.tsx` (mount `VoteOverlay`)
- Test: `tests/unit/vote-queue.test.ts`

**Interfaces:**
- Consumes: `fetchOpenVotes`, `castVote`, `OpenVote`, `getMalusPending/subscribeMalusPending`, `playSound("notify")`, server offset helper used by `MiniTimer`.
- Produces: `nextVote(votes: OpenVote[], answered: Set<number>, nowMs: number): OpenVote | null` (earliest `closesAt` still in the future and not answered).

- [ ] **Step 1:** Failing tests for `nextVote`: skips answered, skips expired, picks earliest closing.
- [ ] **Step 2:** `npm test -- vote-queue` → FAIL; implement; → PASS.
- [ ] **Step 3:** `VoteOverlay`: fetches on mount, on `visibilitychange` to visible, and when the listener signals a `vote` notification (custom event `vv18-vote` on `window`). Modal `<dialog>` like `MalusOverlay` (500 ms tap guard, sound once). Normal: heading "**{subject}** ce l'ha fatta?", mission title, buttons **Sì** / **No**; duel: "Chi ha vinto?" with one button per option name; small link **"Non ho visto"** (`skip`). Countdown mm:ss to `closesAt`; disappears when it reaches 0. Held while `getMalusPending()` is true. After an answer shows "Voto inviato ✓" for 1 s, then next vote or closes. Answer result `closed`/`already` → just move on.
- [ ] **Step 4:** Browser check with two local guests (two tabs/pane + headless): B presses Fatto, A sees pop-up, votes Sì, B's mission becomes approved. Screenshot.
- [ ] **Step 5:** Commit `feat(guest): full-screen vote pop-up`.

### Task 6: Host — Revisione ties and mission form note

**Files:**
- Modify: `src/app/host/review/page.tsx`, `src/app/host/actions.ts` (add `decideDuelVote(pollId: number, winnerAssignmentId: number)` → rpc `decide_duel_vote`, revalidate `/host/review`), `src/components/host/MissionForm.tsx`
- Create: `src/components/host/DuelVoteButtons.tsx`
- Test: `tests/integration/vote.test.ts` (extend: `decideDuelVote` core via admin-as-host client)

- [ ] **Step 1:** Failing integration test: host client calling `decide_duel_vote` picks the winner (already covered in SQL; here test the TS core wrapper `decideDuelVoteCore(client, pollId, winner)` in `src/lib/missions/vote.ts` returns `true`).
- [ ] **Step 2:** Implement; test PASS.
- [ ] **Step 3:** Review page: load `polls` for listed submission ids (`submission_id` for presser, and by `assignment_id`/`other_assignment_id` for duel rows). Pending vote rows show `hv-badge` **"Pareggio {a} – {b}"** or **"Nessun voto"**. Duel tie: render one card for the pair (skip the second row), with `DuelVoteButtons` "Vince {nameA}" / "Vince {nameB}" instead of `ReviewButtons`. Done tab: vote-decided rows show "Deciso dal pubblico {a} – {b}".
- [ ] **Step 4:** `MissionForm`: when `hasVoteCommand(title) || hasVoteCommand(description)`, show `hv-note` "Con /votazione decidono gli invitati votando: prova foto/testo e approvazione automatica non si applicano."
- [ ] **Step 5:** Browser check of Revisione with a seeded tie (normal + duel). Screenshot.
- [ ] **Step 6:** Commit `feat(host): vote ties in Revisione, /votazione note in mission form`.

### Task 7: Full verification

- [ ] `npm test`, `npm run test:int`, `npm run lint`, `npx tsc --noEmit` (after `npx next typegen` if needed), `npm run build` — all green.
- [ ] Recreate local host after integration tests (`node scripts/create-host.mjs`), end-to-end local run: duel with vote, normal with vote, tie → host decides.
- [ ] Report to the user; publishing (db push 0037–0038 to prod, then `git push origin main`) only on their explicit OK.
