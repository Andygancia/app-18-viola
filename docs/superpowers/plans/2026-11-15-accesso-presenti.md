# Accesso "Presenti" Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the driver account a read-only "Presenti" page that shows who has arrived and who hasn't. Link it from a two-tab bar ("QR" / "Presenti").

**Architecture:**
- New route `src/app/accesso/presenti/page.tsx`. It uses the same access guard as `/accesso`.
- A small pure helper splits and sorts the guests.
- A shared `AccessTabBar` client component.
- `AutoRefresh` (30 s) keeps the page fresh.
- No migration.

**Tech Stack:** Next.js 16.4.6 (cacheComponents, Suspense), Tailwind 4 with VV18 tokens, Supabase, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-15-accesso-presenti-design.md`

## Global Constraints

- **Copy (Italian, exact):**
  - tabs "QR" and "Presenti"
  - counters "N PRESENTI · M DA ARRIVARE"
  - section headings "DA ARRIVARE" and "PRESENTI"
  - empty states "Nessuno da aspettare." and "Ancora nessuno."
- **Who is listed:** profiles where `role = 'guest'`, `is_host = false` and `disabled_at` is null.
  - **Present:** `checked_in_at` is not null.
  - **Label:** `display_name`, plus `" (nickname)"` when a nickname exists. Reuse `guestLabel` from `src/lib/profile/label.ts`.
  - **Order:** alphabetical by label (`localeCompare` with `"it"`).
- **Access guard:** same as `/accesso`.
  - A signed-out user goes to `/login`.
  - A non-access user goes to `postLoginPath`.
  - Add `/accesso/presenti` to the protected paths in `src/proxy.ts`. Check how `/accesso` is matched; a prefix match may already cover it.
- **Tab bar:** fixed at the bottom on both `/accesso` and `/accesso/presenti`, with the active tab in violet, respecting the safe area.
  - The QR page keeps its WakeLock, its AutoRefresh and "Esci".
  - The QR must still fit on screen at 360 px with the tab bar visible.
- **Look:** VV18 dark tokens (`vv-*`). Use `font-display`, `font-vv-sans` and `font-vv-mono` only, never `font-mono`/`font-sans`. No emoji.
- **Read-only:** no buttons that change data.
- **Never run `next start`:** it loads production env. Use `npm run dev` only for browser checks.
- **Command prefix:** `export PATH="$HOME/.local/node/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"; export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"`
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

- **Disabled driver** on `/accesso/presenti`: signed out within about 30 s by the AutoRefresh plus the proxy.
- **Guest typing `/accesso/presenti`:** redirected to their own page. The list is not shown.
- **Driver with zero guests:** both empty states show, with no crash.

---

### Task 1: Presenti page and tab bar

**Files:**
- Create:
  - `src/app/accesso/presenti/page.tsx`
  - `src/components/access/AccessTabBar.tsx`
  - `src/lib/access/presence.ts`
- Modify: `src/app/accesso/page.tsx` (add the tab bar, keep the QR fitting); `src/proxy.ts` if needed.
- Test: `tests/unit/presence.test.ts`; `tests/integration/access-role.test.ts` (append one case).

**Interfaces:**
- `splitPresence(rows: { display_name: string; nickname: string | null; checked_in_at: string | null }[]): { present: string[]; missing: string[] }` returns sorted labels.

Steps:

- [ ] **Step 1: Write failing tests.**
  - Unit: `splitPresence` splits, labels with the nickname, and sorts in Italian order.
  - Integration: an access user's own client can select `display_name, nickname, checked_in_at, role, is_host, disabled_at` from profiles and sees the guests.
- [ ] **Step 2: Implement** the helper, the page, the tab bar, the QR page change and the proxy entry.
- [ ] **Step 3: Verify.**
  - Run `npx tsc --noEmit` (build first if route types are missing), `npm run lint`, `npm test`, `npm run test:int` (re-run waves/notifications alone if they flake; never run it concurrently with a build) and `npx next build`.
  - In the browser with `npm run dev`, using a local access user and a couple of local guests (one checked in): check both tabs and the 360 px layout.
  - Use your own browser tab, and leave no background processes running.
- [ ] **Step 4: Commit** with message `feat(accesso): Presenti page for the driver`.
