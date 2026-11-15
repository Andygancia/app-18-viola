# VV18 Home & Mission Alarm Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Home mission list (missions phase) with a sticky mini countdown, a main "most urgent mission" card and counters. Show a full-screen alarm when a new mission arrives, or when the guest opens the app after one arrived.

**Architecture:**
- Pure helpers in `src/lib/missions/active.ts` decide which missions are active, which is most urgent, the counters and the timer stage. They are unit-tested.
- Client components in `src/components/vv/` render the mini timer, the main card and the alarm.
- The alarm lives in the `(guest)` layout, so it shows on every guest tab. It reads the missions loaded by the layout and remembers seen assignment ids in `localStorage`.

**Tech Stack:** Next.js 16.4.6 (cacheComponents, Suspense), Tailwind 4 with VV18 tokens (`font-display`, `font-vv-sans`, `font-vv-mono`, `vv-*` colours, `.vv-card`, `.vv-btn`, `.vv-label`), Supabase Realtime (the existing PhaseListener refreshes on assignment inserts), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-15-vv18-home-alarm-design.md`. The visual reference is `.superpowers/brainstorm/38960-1794742107/content/vv18-alarm-v2.html`, but ALL alarms use fuchsia `#F04DBB`, not only collective ones.

## Global Constraints

- **Copy (Italian, exact):**
  - "VV18 // ALLARME ATTIVO"
  - "ALLARME MISSIONE" (individual and specific missions), "ALLARME COLLETTIVO" (group missions)
  - "TEMPO RIMANENTE"
  - "VEDI MISSIONE"
  - "+N altre missioni in arrivo"
  - "MISSIONE ATTIVA"
  - "TEMPO SCADUTO"
  - "APRI MISSIONE"
  - "+N altre attive"
  - "IN CORSO", "FATTE", "IN REVISIONE"
  - "NESSUN SEGNALE ATTIVO"
  - kind labels: "MISSIONE PERSONALE" (individual), "MISSIONE SEGRETA" (specific); group missions show the team name, or "SQUADRA" if it's unknown.
  - proof line: "Prova: foto" or "Prova: nessuna foto".
- **Alarm colour:** fuchsia `#F04DBB` (`vv-fuchsia`) for every alarm kind.
- **Timer stages:**

  | Stage | Remaining time | Look |
  |---|---|---|
  | `normal` | > 60 s | violet border, white digits |
  | `warn` | ≤ 60 s | `vv-warn`, slow pulse |
  | `danger` | ≤ 30 s | `vv-ko`, stronger pulse |
  | `final` | ≤ 10 s | danger plus larger digits |
  | `expired` | ≤ 0 | "TEMPO SCADUTO" |

  Pulses use `motion-safe:` only. No hard flashing.
- **Time:** always use server-offset time (pass `serverNow` from the server, as `Countdown` does). Never reset on reload.
- **Active mission:** `active` is true, status is `todo` or `rejected`, and it isn't expired.
- **Urgency:** timed missions by `expiresAt` ascending, then untimed ones by `releasedAt` descending. Reuse or extend `sortByUrgency` in `src/lib/missions/timing.ts`.
- **Seen alarms:** `localStorage` key `vv18-seen-alarms`, holding a JSON array of assignment ids (cap it at the latest 200). Every access is wrapped in try/catch.
- **Destinations:** "APRI MISSIONE" and "VEDI MISSIONE" go to `/missioni#m-<assignmentId>`. MissionList items get `id="m-<assignmentId>"` and a scroll margin, so they are not hidden under the header.
- **Guest fonts:** `font-vv-sans`, `font-vv-mono` and `font-display` only. Never use `font-mono` or `font-sans` on the guest side. No emoji.
- **Command prefix:** `export PATH="$HOME/.local/node/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"; export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"`
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

- **Wave of 3 missions while the app is open:** exactly one alarm shows (the most urgent) with "+2 altre missioni in arrivo". After "VEDI MISSIONE", none of the three re-alarms.
- **Reload while the alarm or mini timer is showing:** the time continues from the server time, the alarm does not reappear for missions already seen, and it does reappear for missions not yet seen.
- **Mission expires while it is shown in the mini timer:** "TEMPO SCADUTO" shows briefly, then the next mission (or nothing).
- **`localStorage` throws (private mode):** the pages still render. The alarm may repeat but never crashes.
- **Arrival or finished phase:** no alarm and no mini timer. Access users and first-access guests never see the alarm.

---

### Task 1: Active-mission helpers, mini timer and Home (missions phase)

**Files:**
- Create:
  - `src/lib/missions/active.ts`
  - `src/components/vv/MiniTimer.tsx`
  - `src/components/vv/ActiveMissionCard.tsx`
- Modify:
  - `src/app/(guest)/home/page.tsx` (missions phase only)
  - `src/components/guest/MissionList.tsx` (add `id="m-<assignmentId>"` and the scroll margin)
- Test: `tests/unit/active-missions.test.ts`

**Interfaces:**
- Produces, in `active.ts`:
  - `flattenMissions(data: MissionData): MissionCard[]`
  - `activeMissions(cards: MissionCard[], nowMs: number): MissionCard[]`, returning active missions sorted by urgency
  - `missionCounters(cards: MissionCard[], nowMs: number): { inCorso: number; fatte: number; inRevisione: number }`
  - `timerStage(remainingMs: number): "normal" | "warn" | "danger" | "final" | "expired"`
  - `kindLabel(kind, teamName?: string | null): string`
- Components:
  - `<MiniTimer missions={MissionCard[]} serverNow={string} />` is a client component. It ticks every second and shows the most urgent *timed* active mission. When that mission expires it shows "TEMPO SCADUTO" for about 2 s, then moves on. It renders nothing when there are no timed active missions. It is sticky under the header.
  - `<ActiveMissionCard missions serverNow teamName />` shows the first active mission (kind label, title, points, remaining time if timed), an "APRI MISSIONE" link, and "+N altre attive" when N > 0. With no active missions it shows the "NESSUN SEGNALE ATTIVO" card.
- **Home (missions phase):** shows, in order, MiniTimer, ActiveMissionCard, then the three counters (IN CORSO / FATTE / IN REVISIONE) and the collapsed rules card. Remove MissionList from Home; it stays on `/missioni`. The arrival and finished phases are unchanged.
- **Team name:** if `loadMissions` doesn't return it, add `teamName: string | null` to `MissionData`, using the group name from `groups(name)` for the user's group. Keep existing callers working.

Steps:

- [ ] **Step 1: Write failing unit tests:**
  - `activeMissions` excludes pending, approved, inactive and expired missions, and orders timed missions before untimed ones;
  - `missionCounters`: approved counts as fatte, pending as in revisione, todo or rejected (active and not expired) as in corso;
  - `timerStage` boundaries: 61000 → normal, 60000 → warn, 30000 → danger, 10000 → final, 0 → expired;
  - `kindLabel` for individual, specific, and group with and without a team name.
- [ ] **Step 2: Run** the tests. Expected: FAIL.
- [ ] **Step 3: Implement** the helpers, then the components and the Home changes.
- [ ] **Step 4: Verify.** Run `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run test:int` and `npx next build`. Do a browser check at 360 px if possible (see Global Constraints for local test data).
- [ ] **Step 5: Commit** with message `feat(vv18): home mini timer and most-urgent mission card`.

### Task 2: Full-screen mission alarm

**Files:**
- Create:
  - `src/components/vv/MissionAlarm.tsx`
  - `src/lib/vv/seen-alarms.ts`
- Modify: `src/app/(guest)/layout.tsx` (load missions when phase is `missions`; render `<MissionAlarm>` only for guests with a nickname who are not access users)
- Test: `tests/unit/seen-alarms.test.ts`

**Interfaces:**
- Produces, in `seen-alarms.ts`:
  - `readSeen(): Set<number>`
  - `markSeen(ids: number[]): void`
  - `unseenActive(cards: MissionCard[], seen: Set<number>, nowMs: number): MissionCard[]`

  All `localStorage` access is in try/catch and capped at 200 ids.
- `<MissionAlarm missions serverNow teamName />` is a client component. On mount, and whenever `missions` changes (PhaseListener's `router.refresh()` after an assignment INSERT), it computes the unseen active missions. If there are any, it shows the overlay for the most urgent one:
  - intro: about 1.5 s, darkening, then a glitch of at most 0.5 s, then "ALLARME MISSIONE"/"ALLARME COLLETTIVO", all `motion-safe`;
  - "VV18 // ALLARME ATTIVO" at the top;
  - a large live countdown, or no countdown for untimed missions;
  - "TEMPO RIMANENTE";
  - a card with kind label, icon, title, description, "+P PT" and the proof line;
  - "VEDI MISSIONE";
  - "+N altre missioni in arrivo" when there are more.

  "VEDI MISSIONE" marks every displayed unseen id as seen, closes the overlay and navigates to `/missioni#m-<id>`. The overlay is a modal dialog: focus moves inside, the page behind is inert, and Escape also marks the missions seen and closes it.
- **Icons:** add `IconTarget`, `IconUnlock` and `IconGroup` to `src/components/vv/icons.tsx`, in the same thin-line style.

Steps:

- [ ] **Step 1: Write failing unit tests** for `readSeen` and `markSeen` (round trip, cap, throwing storage) and for `unseenActive` (excludes seen and inactive missions, keeps urgency order).
- [ ] **Step 2: Implement** the helpers, the icons, MissionAlarm and the layout wiring.
- [ ] **Step 3: Verify.** Run tsc, lint, both suites and build. In the browser, check that inserting an assignment for the test guest (admin client) shows the alarm, that "VEDI MISSIONE" lands on the mission, and that a reload doesn't re-alarm.
- [ ] **Step 4: Commit** with message `feat(vv18): full-screen mission alarm`.

### Task 3: Visual check and ship

- [ ] **Visual check (controller):** in the browser at 360 px, check the alarm (one kind each), the mini timer stages, the main card, the counters, and the arrival-phase Home unchanged.
- [ ] **Ship:** merge to main and push (no migration).
