# Guest Navigation Speed Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Switching between guest tabs (Home / Missioni / Classifica / mission detail) should give feedback instantly and finish quickly.

**Diagnosis (done, controller):**
- Vercel functions ran in iad1 (Washington), while Supabase is in eu-west-1 (Ireland), so every database round trip cost about 85 ms. The functions were moved to dub1 via `vercel.json` (commit 830f91b, already deployed).
- Every guest navigation still makes many sequential queries, and some are duplicated between the `(guest)` layout and the page:
  - `auth.getUser`, profile and settings are each fetched by both the layout and the page;
  - missions are loaded by both the layout (for the alarm) and Home/Missioni.
- No route has a `loading.tsx`, so a tap shows nothing until the server answers.

**Architecture:**
- Add `loading.tsx` skeletons inside `src/app/(guest)/`.
- Wrap the per-request guest data reads in React `cache()` helpers, so the layout and the page share one fetch per request.
- Parallelize the independent queries.

**Tech Stack:** Next.js 16.4.6 App Router with `cacheComponents: true` (read `node_modules/next/dist/docs` on `loading.js`, Suspense and `React.cache` before coding), Supabase SSR client, Tailwind 4 with VV18 tokens.

## Global Constraints

- **No behaviour changes:** keep the same redirects (access users → `/accesso`, first-access guests → `/home` setup), the same data and the same copy. This is performance only.
- **Skeleton look:** VV18 dark theme. Use `.vv-card`-shaped blocks in `bg-vv-card`, with a slow `motion-safe:animate-pulse`. No text except the existing headings where it's natural (e.g. "LE TUE MISSIONI"). No emoji. Guest fonts are `font-display`, `font-vv-sans` and `font-vv-mono` only.
- **Skeletons render inside the guest layout:** the header and tab bar stay visible. Only the page body is replaced.
- **Caching scope:** per request only (React `cache()`). No cross-request caching of user data, and no `"use cache"` on anything that reads cookies or auth.
- **Command prefix:** `export PATH="$HOME/.local/node/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"; export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"`
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

- **Client tab switch:** the skeleton appears immediately and the header/tab bar don't flash.
- **Full page load of `/home` for a first-access guest:** still shows only the setup screen, not a skeleton followed by the setup.
- **A cached profile read** must never leak between users or between requests.

---

### Task 1: Instant loading skeletons

**Files:**
- Create:
  - `src/components/vv/PageSkeleton.tsx`
  - `src/app/(guest)/home/loading.tsx`
  - `src/app/(guest)/missioni/loading.tsx`
  - `src/app/(guest)/missioni/[id]/loading.tsx`
  - `src/app/(guest)/leaderboard/loading.tsx`
- Test: none (visual); verify with `next build` and a browser check.

**Interfaces:**
- `<PageSkeleton variant="home" | "missioni" | "detail" | "leaderboard" />` renders block shapes roughly matching each page:
  - **home:** one large card and a row of 3 small counters;
  - **missioni:** a heading, 3 chips and 3 cards;
  - **detail:** a back link, a big number block, a title and a button;
  - **leaderboard:** a list of 5 rows.
- Each `loading.tsx` default-exports the matching variant.
- **Check the layout's Suspense boundary:** confirm that on client navigation between tabs the layout (header and tab bar) stays and only the page segment shows the skeleton. If the layout's own Suspense fallback ("Caricamento…") would show instead, adjust it so the skeleton is what appears.

Steps:

- [ ] **Step 1:** Implement `PageSkeleton` and the four `loading.tsx` files.
- [ ] **Step 2:** Run `npx tsc --noEmit`, `npm run lint` and `npx next build`. In the browser (dev server, local test user), check that switching tabs shows the skeleton immediately with the header and tab bar unchanged.
- [ ] **Step 3: Commit** with message `perf(vv18): instant loading skeletons for guest tabs`.

### Task 2: Share per-request guest data and parallelize queries

**Files:**
- Create: `src/lib/guest/request-data.ts`
- Modify:
  - `src/app/(guest)/layout.tsx`
  - `src/app/(guest)/home/page.tsx`
  - `src/app/(guest)/missioni/page.tsx`
  - `src/app/(guest)/missioni/[id]/page.tsx`
  - `src/app/(guest)/leaderboard/page.tsx`
- Test: `tests/unit/request-data.test.ts` if a pure part exists; otherwise rely on the existing integration tests plus a browser check.

**Interfaces:**
- `src/lib/guest/request-data.ts` exports React `cache()`-wrapped async functions:
  - `getSupabase()`: the server client;
  - `getAuthUser()`;
  - `getMyProfile()`: the union of the columns the layout and pages need (nickname, display_name, avatar_path, role, is_host, rules_accepted_at, …);
  - `getEventSettings()`: the union of the columns needed (phase, leaderboard_visible, max_songs_per_guest, auto_approve if needed);
  - `getMyMissions()`: `loadMissions` for the current user, only meaningful in the missions or finished phase.
- **Layout and pages:** use these helpers instead of their own duplicate queries, and run independent reads with `Promise.all` (e.g. settings and profile together).
- **Keep:** all existing guards and redirects exactly as now.

Steps:

- [ ] **Step 1:** Implement the helpers and switch the layout and pages to them, parallelizing where independent.
- [ ] **Step 2:** Run `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run test:int` (re-run `waves`/`notifications` alone if they flake) and `npx next build`. In the browser, check Home (arrival and missions phases), Missioni, the mission detail, Classifica, the first-access setup and an access user being redirected.
- [ ] **Step 3: Commit** with message `perf(vv18): share per-request guest data and parallelize queries`.
