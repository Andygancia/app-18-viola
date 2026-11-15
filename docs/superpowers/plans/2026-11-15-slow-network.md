# Slow-Network Performance ("pacchetto rapido") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a weak connection, make guest tab switches instant. The app should open even with almost no network, and do less refetching.

**Architecture:**
- **Instant tabs:** the guest tab routes are fully prefetched with their per-session data, and kept in the client router cache for about 60 s. This uses Next 16 Cache Components' per-link prefetch plus a private, browser-only cache lifetime.
- **Service worker:** `public/sw.js` gains a cache-first store for immutable static assets and an offline fallback page for navigations.
- **Fewer refreshes:** client listeners debounce and gate `router.refresh()`.
- **Stable avatars:** avatar signed URLs are memoized server-side, so the same avatar keeps the same URL for about an hour.

**Tech Stack:** Next.js 16.4.6 (`cacheComponents: true`, `partialPrefetching: true`), Service Worker API, Supabase Storage signed URLs, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-15-slow-network-design.md`

## Global Constraints

- **Freshness: max staleness about 60 s** for a tab opened from cache.
  - Realtime events (new assignment, `event_settings` change, notification INSERT) must still update the visible screen within a few seconds via `router.refresh()`.
  - The mission alarm and header points must never show pre-event data after a realtime event.
- **The service worker never caches** HTML documents with data, RSC payloads (requests with an `RSC` header or `_rsc` param), `/api/*`, Supabase requests (other origins), POST requests or auth responses.
  - It caches only same-origin GETs under `/_next/static/`, plus `/icon-192.png`, `/icon-512.png`, `/icon-maskable-512.png`, `/apple-touch-icon.png`, `/manifest.webmanifest` and the offline page.
  - Push and notificationclick handlers stay unchanged.
- **Updates:**
  - Cache name `vv18-static-v1`. `activate` deletes caches whose name starts with `vv18-` and differs from the current one.
  - `/_next/static/` files are content-hashed, so cache-first is safe for them. Never cache-first a non-hashed URL except the icons, manifest and offline page; those use stale-while-revalidate.
- **Offline page:**
  - static route `src/app/offline/page.tsx`, VV18 look (`vv-*` tokens; fonts `font-display`, `font-vv-mono`, `font-vv-sans` only);
  - copy, exact: title `CONNESSIONE ASSENTE`, text `Controlla la rete e riprova.`, button `RIPROVA` (reloads the current page);
  - it must be fully static, with no auth and no data;
  - the service worker serves it only when a navigation request fails at the network level.
- **Refresh gating:**
  - **`PhaseListener`:** refresh on `visibilitychange` only if the page was hidden for more than 30000 ms.
  - **Debounce:** realtime-triggered refreshes in `PhaseListener` and `NotificationListener` are debounced with a 500 ms window. Several events in that window give one `router.refresh()`.
  - **No extra delay:** the BONUS overlay and the toast still show immediately. Only the refresh is debounced.
- **Avatars:** the same `avatar_path` returns the same signed URL for at least 50 minutes; the signed URL TTL is 3600 s. This applies to the guest layout, Home and `src/lib/profile/avatars.ts`.
- **Host side:** no behaviour change on host pages.
- **No DB migration.**
- **Production-mode verification:**
  - **Never run `next start` in this checkout:** it loads `.env.production.local`.
  - To measure in production mode, create a temporary git worktree outside the repo (e.g. in `/private/tmp`). Copy `.env.local` into it as `.env.local` only, and never copy `.env.production.local`. Then run `npm ci`, `npx next build` and `npx next start -p 3100` there, against LOCAL Supabase.
  - Kill that server and remove the worktree afterwards.
- **Command prefix:** `export PATH="$HOME/.local/node/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"; export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"`
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

- **A wave is released while the guest sits on a cached tab:** the alarm still appears and the list updates within a few seconds. Checked by the Task 1 browser test.
- **A new deploy:** the old SW cache is deleted on activate, and pages load new chunks without a stuck old bundle. Checked by the Task 2 unit test on the cache-name filter, plus a manual check.
- **A logged-out or different user on the same phone:** no previous user's data is ever served from the SW or a shared cache. The SW caches no data; the private cache is per session. Checked in Task 2 (the request filter tests) and Task 1 (the logout/login check).
- **The network drops mid-navigation:** the offline page appears, and RIPROVA recovers once the network is back. Manual check in Task 2.
- **Several realtime events within 500 ms:** they produce exactly one refresh. Checked by the Task 3 unit test.

---

### Task 1: Instant tab switching (prefetch + private cache)

**Files:**
- Modify:
  - `src/components/vv/TabBar.tsx` (per-link full prefetch on the three tab links)
  - `src/lib/guest/request-data.ts` and/or the guest pages `src/app/(guest)/home/page.tsx`, `src/app/(guest)/missioni/page.tsx`, `src/app/(guest)/leaderboard/page.tsx`, so their per-session data becomes cacheable in the browser with a lifetime of about 60 s (stale ≤ 60 s)
  - `next.config.ts`, only if a config knob is needed

**Interfaces:** the existing exports of `request-data.ts` keep their names and return types.

- [ ] **Step 1: Read the Next 16 docs before coding:**
  - `node_modules/next/dist/docs/01-app/02-guides/` (optimizing-prefetching, instant-navigation, preserving-ui-state, prefetching);
  - `03-api-reference/01-directives/use-cache-private.md` (or wherever it lives);
  - `03-api-reference/04-functions/cacheLife.md` and `refresh`/`router.refresh` semantics;
  - `05-config/01-next-config-js/staleTimes.md`.

  Pick the mechanism that meets the freshness constraint. Note in the report why, and how `router.refresh()` bypasses or invalidates the private cache.
- [ ] **Step 2: Baseline measurement.**
  - In a production-mode worktree (see Global Constraints) with Chrome DevTools-style throttling, measure tab-switch time from tap to content visible for Home→Missioni, Missioni→Classifica and back.
  - Throttling: the browser pane's own throttling if available; otherwise CDP `Network.emulateNetworkConditions` with 400 ms latency, 400 kbps down and 200 kbps up, via `javascript_tool` or a small Playwright-free script.
  - Record the numbers in the report.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Measure again** with the same method and record the numbers.
- [ ] **Step 5: Freshness check in production mode,** logged in as a local guest:
  - while on cached Home, award a bonus with a one-off local script calling the `award_bonus` RPC with the service role from `.env.local`: the overlay shows and the header points update;
  - release a wave or insert an assignment locally: the alarm appears;
  - log out and log in as another local guest: no data from the first guest shows anywhere.
- [ ] **Step 6:** Run `npx tsc --noEmit`, `npm run lint`, `npm test` and `npx next build` in the main checkout. Then commit with message `perf(guest): instant tab switching with prefetch and private cache`.

### Task 2: Service worker static cache and offline page

**Files:**
- Create:
  - `src/app/offline/page.tsx`
  - `src/lib/sw/rules.ts`: pure request-classification helpers, mirrored in the SW
- Modify:
  - `public/sw.js`
  - `src/proxy.ts`, only if `/offline` would otherwise be redirected to login. It must stay public.
- Test: `tests/unit/sw-rules.test.ts`

**Interfaces:**
- `classifyRequest(input: { url: string; method: string; mode: string; origin: string; headers: Record<string, string> }): "static" | "asset" | "navigate" | "bypass"`:
  - `static` is a same-origin GET under `/_next/static/`;
  - `asset` is a same-origin GET of the icons, manifest or `/offline`;
  - `navigate` is `mode === "navigate"`;
  - everything else is `bypass`, including any RSC header or `_rsc` param, `/api/`, other origins and non-GET requests.
- `staleCacheNames(names: string[], current: string): string[]` returns the names that start with `vv18-` and are not equal to `current`.
- `public/sw.js` can't import TS: copy the same logic inline, with a comment pointing at `src/lib/sw/rules.ts`. The tests cover the TS copy, and the reviewer checks that the two copies match.

**SW behaviour:**
- `install` precaches `/offline` and the icons/manifest.
- `fetch`:
  - `static` → cache-first, falling back to the network and storing the response if it is ok;
  - `asset` → stale-while-revalidate;
  - `navigate` → network only; if it fails, the cached `/offline`;
  - `bypass` → not handled by the SW.
- `activate` deletes `staleCacheNames`.

- [ ] **Step 1: Write failing tests** for `classifyRequest`:
  - `/_next/static/chunks/a.js` GET same-origin → `static`;
  - the same URL with POST → `bypass`;
  - `/icon-192.png` → `asset`;
  - `/home` with `mode` `navigate` → `navigate`;
  - `/home?_rsc=abc` → `bypass`;
  - `/home` with header `rsc: 1` → `bypass`;
  - `/api/push/dispatch` → `bypass`;
  - `https://x.supabase.co/rest/v1/...` → `bypass`.

  And for `staleCacheNames(["vv18-static-v0", "vv18-static-v1", "other"], "vv18-static-v1")` → `["vv18-static-v0"]`.
- [ ] **Step 2:** Run `npx vitest run tests/unit/sw-rules.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the rules, the offline page and the SW.
- [ ] **Step 4: Verify.**
  - Run the unit tests, tsc, lint and build.
  - In the production-mode worktree:
    - after one visit, set the network offline. Reloading `/home` shows `CONNESSIONE ASSENTE`, and RIPROVA works once the network is back online;
    - the static chunks are served from the SW cache;
    - push still works, or at least the push/notificationclick handlers are untouched in the diff.
- [ ] **Step 5: Commit** with message `perf(sw): cache static assets and offline page`.

### Task 3: Fewer refreshes and stable avatar URLs

**Files:**
- Create:
  - `src/lib/vv/refresh-gate.ts`
  - `src/lib/profile/signed-avatar.ts`
- Modify:
  - `src/components/guest/PhaseListener.tsx`
  - `src/components/guest/NotificationListener.tsx`
  - `src/app/(guest)/layout.tsx`
  - `src/app/(guest)/home/page.tsx`
  - `src/lib/profile/avatars.ts`
- Test:
  - `tests/unit/refresh-gate.test.ts`
  - `tests/unit/signed-avatar.test.ts`

**Interfaces:**
- `createDebouncedRefresh(refresh: () => void, waitMs = 500): { trigger(): void; cancel(): void }` is a trailing debounce.
- `shouldRefreshOnVisible(hiddenAt: number | null, now: number, minHiddenMs = 30000): boolean`
- `signedAvatarUrls(client, paths: string[]): Promise<Map<string, string>>` memoizes per path for 50 minutes. It uses a module-level `Map<path, { url, expiresAt }>` (one per server instance) or a Next `"use cache"` function with `cacheLife` of about 50 min. Choose one and justify it in the report; the cache must not cross users in a way that leaks private photos. Avatars are viewable by all authenticated guests already (leaderboard), so sharing a signed URL between guests is acceptable. Signed URL TTL 3600 s.
- `src/lib/profile/avatars.ts` keeps its exported signature and delegates to `signedAvatarUrls`.

- [ ] **Step 1: Write failing tests.**
  - **Debounce** (with fake timers): 3 triggers within 500 ms → `refresh` is called once, 500 ms after the last trigger. Triggers 600 ms apart → 2 calls. `cancel` → no call.
  - **`shouldRefreshOnVisible`:**
    - `(null, 1000)` → false;
    - `(0, 29999)` → false;
    - `(0, 30001)` → true.
  - **`signedAvatarUrls`**, with a stub client that counts `createSignedUrls` calls:
    - a second call for the same path within 50 min returns the identical URL with no new client call;
    - after 50 min (fake clock) it re-signs;
    - mixed known and unknown paths sign only the unknown ones.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement** the helpers and wire them in.
  - `PhaseListener` stores `hiddenAt` when hidden and checks it on visible.
  - Both listeners route their `router.refresh()` calls through one shared debounced refresh per component.
  - The BONUS overlay, the toast and the sound still fire immediately.
- [ ] **Step 4: Verify.**
  - Run the unit tests, tsc, lint, `npm test` and build.
  - In the browser (dev server on :3000 is fine for this):
    - two quick bonuses → both overlays show, with one refresh;
    - the header avatar URL is unchanged across two navigations.
- [ ] **Step 5: Commit** with message `perf(guest): debounce refreshes and stable avatar URLs`.

### Task 4: Ship

- [ ] After the user approves:
  - merge to main and push (no migration);
  - after Vercel shows Ready, check on a phone that tabs switch instantly and that airplane mode shows `CONNESSIONE ASSENTE`.
