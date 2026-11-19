# Host Dashboard VV18 (passo 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dark VV18 host shell with a left sidebar menu, and a new `/host` Dashboard with live cards and a DB/server load chart.

**Architecture:** `src/app/host/layout.tsx` becomes a dark shell (sidebar ≥ lg, top bar + drawer below lg); inner pages render in a light rounded panel until step 2. `/host` server-renders dashboard data from `src/lib/host/dashboard.ts`; a client `LoadCard` polls `GET /api/host/load` (backed by `host_db_stats()` from migration 0036) every 10 s.

**Tech Stack:** Next.js 16 App Router (cacheComponents, Suspense, `connection()`), Supabase, Tailwind 4 with `--vv-*` tokens, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-19-host-dashboard-vv18-design.md`

## Global Constraints

- No heavy animations, no emoji: only colour/opacity transitions ≤150 ms; thin-line icons via `makeIcon` in `src/components/vv/icons.tsx`.
- No new dependencies; chart is hand-written SVG.
- No background jobs/tables in production; one poll every 10 s, only while the tab is visible.
- Projector (`/host/leaderboard?proiettore=1`) and print views show no menu (keep `print:hidden`).
- Inner pages unchanged in this step; shown inside `bg-white text-zinc-900 rounded-2xl` panel.
- Publish: migration 0036 to prod **first** (`supabase db push`, host approval), then merge + push.
- UI copy in Italian.

## Review Focus

- Load endpoint called by a guest or logged-out browser → 401/403 JSON, never stats (Task 1 test).
- Fetch fails / times out (network drop at the party) → chart shows gap and "Nessuna risposta", polling continues (Task 3 test on `nextSamples`).
- First sample (no previous `xact`) or clock going backwards / counter reset after DB restart → query/s is `null`, not negative or Infinity (Task 3 test).
- Empty evening (0 guests, no plan, empty leaderboard) → every card renders with zeros/"—", no crash (Task 2 test).
- Only `waiting` plan rows and no `planned` ones → next mission "—" plus warning, no negative countdown (Task 2 test).

---

### Task 1: DB stats function + load endpoint

**Files:**
- Create: `supabase/migrations/0036_host_db_stats.sql`
- Create: `src/app/api/host/load/route.ts`
- Test: `tests/integration/host-db-stats.test.ts`

**Interfaces:**
- Produces: SQL `public.host_db_stats() returns json` → `{active:int, clients:int, max_connections:int, xact:bigint (commit+rollback), at:timestamptz}`; raises `not_host` (errcode 42501) when `not public.is_host()`.
- Produces: `GET /api/host/load` → 200 `{dbActive:number, dbClients:number, dbMax:number, xact:number, at:string, dbMs:number}` with `Cache-Control: no-store`; 401 `{error:"unauthorized"}` without session, 403 `{error:"forbidden"}` for non-host.

- [ ] **Step 1: Check visibility of sessions (read-only)** — locally run `select pg_has_role('postgres','pg_read_all_stats','member');` (via `npx supabase db` / psql on the local DB). Expected `t`. Record result in the commit message. (Prod check is done by the controller before publish.)
- [ ] **Step 2: Write failing integration test** `tests/integration/host-db-stats.test.ts`:
  - `it("host gets stats")`: host client `rpc("host_db_stats")` → `data.clients >= 1`, `data.max_connections > 0`, `data.active >= 0`, `typeof data.xact` number-like, no error.
  - `it("guest is refused")`: guest client rpc → `error` not null, `data` null.
- [ ] **Step 3: Run** `npm run test:int -- host-db-stats` → FAIL (function missing).
- [ ] **Step 4: Write migration 0036**: `language sql`/plpgsql `security definer set search_path = public, pg_catalog`; `clients` = count of `pg_stat_activity` where `datname = current_database() and backend_type = 'client backend' and pid <> pg_backend_pid()`; `active` = same plus `state = 'active'`; `max_connections` = `current_setting('max_connections')::int`; `xact` from `pg_stat_database where datname = current_database()`. `revoke all ... from public; grant execute ... to authenticated;`. Apply locally (`npx supabase migration up`).
- [ ] **Step 5: Run** test → PASS.
- [ ] **Step 6: Implement route** `src/app/api/host/load/route.ts`: `createClient()` server client, `auth.getUser()` (401), profile `is_host` (403), time the rpc with `performance.now()`, return JSON above. No `runtime` export (see push route comment).
- [ ] **Step 7: Run** `npm run lint && npx tsc --noEmit` → clean. Run full `npm test`.
- [ ] **Step 8: Commit** `feat(host): host_db_stats + /api/host/load` — then recreate local host with `scripts/create-host.mjs` (integration tests wipe the local DB).

### Task 2: Dashboard data loader

**Files:**
- Create: `src/lib/host/dashboard.ts`
- Test: `tests/unit/host-dashboard.test.ts`, `tests/integration/host-dashboard.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type DashboardData = {
    phase: Phase;
    guests: { total: number; present: number; rulesRead: number;
              recent: { id: string; name: string; avatarUrl: string | null; checkedInAt: string }[] }; // last 5 by checked_in_at desc
    review: { proofs: number; contested: number };
    plan: { released: number; total: number /* excl. cancelled */; waiting: number;
            next: { title: string; plannedAt: string } | null; recentProofs: number /* submissions created_at > now-15min */ };
    top3: { name: string; points: number }[];
    shuttle: { trip: "auto" | "none" | "out" | "back"; returnAt: string | null; out: number; back: number; boarded: number };
    songs: { queued: number; played: number };
  };
  export async function loadDashboard(supabase: SupabaseClient, admin: SupabaseClient, now?: Date): Promise<DashboardData>;
  export function minutesUntil(iso: string, now: Date): number; // ceil, never negative (0)
  ```
- Filters reused verbatim: proofs = `submissions.status='pending' and assignment_id not null`; contested via admin client `malus_reports.status='contested'`; guests = `is_host=false, role='guest'`; top3 from `rpc("leaderboard")` (first 3, existing `LeaderboardRow` fields); `next` = earliest `mission_plan` `status='planned' and planned_at > now`, title from `missions.title` (null mission → "Missione"). Avatar URL via the existing signed-avatar helper in `src/lib/profile/signed-avatar.ts`.

- [ ] **Step 1: Unit test** `minutesUntil`: `+90s → 2`, `+0 → 0`, `-5min → 0`.
- [ ] **Step 2: Integration test** `loadDashboard`: (a) after `resetDb` with only a host → all counts 0, `top3` `[]`, `next` null, `phase` "arrival"; (b) one `waiting` plan row only → `plan.waiting === 1`, `next === null`; (c) 2 guests, 1 checked in → `guests.present === 1`, `recent.length === 1`; (d) a `cancelled` row is excluded from `plan.total`.
- [ ] **Step 3: Run** both → FAIL.
- [ ] **Step 4: Implement** with one `Promise.all`.
- [ ] **Step 5: Run** → PASS; lint + tsc.
- [ ] **Step 6: Commit** `feat(host): dashboard data loader`.

### Task 3: Load sampling logic + chart components

**Files:**
- Create: `src/lib/host/load.ts`
- Create: `src/components/host/dashboard/Sparkline.tsx`, `src/components/host/dashboard/LoadCard.tsx`
- Test: `tests/unit/host-load.test.ts`

**Interfaces:**
- Consumes: `/api/host/load` response (Task 1).
- Produces:
  ```ts
  export type LoadSample = { t: number; ok: boolean; serverMs: number | null; dbClients: number | null;
                             dbMax: number | null; dbActive: number | null; qps: number | null; xact: number | null };
  export type LoadStatus = "Normale" | "Sotto sforzo" | "Lento" | "Al limite" | "Nessuna risposta";
  export const MAX_SAMPLES = 60;
  export function serverStatus(ms: number | null): LoadStatus;          // null→"Nessuna risposta", <800 Normale, <2000 Sotto sforzo, else Lento
  export function dbStatus(clients: number | null, max: number | null): LoadStatus; // null→"Nessuna risposta", <50% Normale, <80% Sotto sforzo, else Al limite
  export function nextSamples(prev: LoadSample[], s: Omit<LoadSample, "qps">): LoadSample[]; // computes qps, keeps last MAX_SAMPLES
  ```
  `qps` = `(xact - lastOkXact) / ((t - lastOkT)/1000)`, `null` if no previous ok sample, dt ≤ 0, or delta < 0.
- `Sparkline({ values: (number|null)[], max?: number, label: string })`: SVG `viewBox 0 0 120 32`, polyline stroke `var(--vv-violet)` + faint area fill; null breaks the line; `role="img"` + `aria-label`.
- `LoadCard`: client; fetch every 10 s with `AbortController` timeout 8 s, skip when `document.visibilityState === "hidden"`, fetch immediately on becoming visible; serverMs measured in browser; two rows "Database" (clients/max, active secondary, qps) and "Server" (ms), each with status text coloured ok/warn/ko token and a `Sparkline`.

- [ ] **Step 1: Unit tests**: `serverStatus(799)="Normale"`, `(800)="Sotto sforzo"`, `(2000)="Lento"`, `(null)="Nessuna risposta"`; `dbStatus(29,60)="Normale"`, `(30,60)="Sotto sforzo"`, `(48,60)="Al limite"`; `nextSamples` first ok sample → qps null; second +10 s with xact +50 → qps 5; failed sample between → qps computed from last ok; xact decreasing → null; 61 pushes → length 60.
- [ ] **Step 2: Run** `npm test -- host-load` → FAIL.
- [ ] **Step 3: Implement** `load.ts`, then `Sparkline.tsx`, `LoadCard.tsx`.
- [ ] **Step 4: Run** → PASS; lint + tsc.
- [ ] **Step 5: Commit** `feat(host): load sampling and chart`.

### Task 4: Host shell (sidebar + drawer + dark theme)

**Files:**
- Modify: `src/app/host/layout.tsx`
- Create: `src/components/host/shell/HostNav.tsx` (client), `src/components/host/shell/nav-items.ts`
- Modify: `src/components/vv/icons.tsx` (add icons as needed: dashboard grid, phases, people, target/missions, calendar/plan, check-review, plus-minus/points, trophy, camera, music, info, qr, archive, gear exists, logout, menu, close)
- Modify: `src/components/host/ReviewCount.tsx` (badge colours → `bg-vv-fuchsia text-white`)
- Test: `tests/unit/host-nav.test.ts`

**Interfaces:**
- Produces: `NAV_GROUPS: { title: string; items: { href: string; label: string; icon: IconName }[] }[]` in order: *Serata* (Dashboard `/host`, Fasi, Revisione, Assegna punti, Classifica), *Preparazione* (Invitati, Missioni, Piano, Info, QR), *Contenuti* (Foto, Canzoni), *Archivio* (Serate, Impostazioni). `export function isActive(href: string, pathname: string): boolean` — `/host` exact only; others exact or `pathname.startsWith(href + "/")`.
- `HostNav({ reviewBadge: ReactNode, logout: ReactNode })`: ≥ lg fixed left column (w-60, `bg-vv-card`, border right `vv-card2`), logo "VV18" `.vv-logo` + "Host"; active item `bg-vv-card2 text-vv-text` with violet left bar, others `text-vv-text2 hover:text-vv-text`. < lg: top bar with logo + menu button (`aria-expanded`, `aria-controls`), drawer overlay closes on outside click, Escape, route change. Hidden when `useSearchParams().get("proiettore") === "1"` and on print.
- Layout: dark wrapper `vv-theme min-h-dvh lg:pl-60`; content `mx-auto max-w-5xl px-4 py-6`. Inner pages other than `/host` wrapped in light panel: done in layout via a small client wrapper `HostContent` that uses `usePathname()` — `/host` → no panel (dashboard is dark); others → `rounded-2xl bg-white p-4 text-zinc-900 sm:p-6`; projector → no panel, no padding change from today. Esci keeps `logoutAction` form, styled `text-vv-ko`.

- [ ] **Step 1: Unit test** `isActive`: (`/host`,`/host`)=true, (`/host`,`/host/guests`)=false, (`/host/guests`,`/host/guests/abc`)=true, (`/host/plan`,`/host/planx`)=false; `NAV_GROUPS` flat hrefs equal the 14 current links (Riepilogo→Dashboard).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** nav-items, icons, HostNav, HostContent, layout. Keep `HostGuard`, `InstallExemptMarker`, `Suspense` around `ReviewCount`; `useSearchParams` components need a `Suspense` boundary.
- [ ] **Step 4: Run** tests, lint, tsc → clean.
- [ ] **Step 5: Commit** `feat(host): VV18 sidebar shell`.

### Task 5: Dashboard page

**Files:**
- Modify: `src/app/host/page.tsx`
- Create: `src/components/host/dashboard/Card.tsx`, `src/components/host/dashboard/PhaseCard.tsx` (and other small cards in the same folder as the implementer sees fit)

**Interfaces:**
- Consumes: `loadDashboard`, `minutesUntil` (Task 2), `LoadCard` (Task 3), icons (Task 4), `AutoRefresh` (`seconds={30}`, `pauseWhenHidden`).
- `Card({ icon, title, href?, tone?: "default"|"warn"|"ok", children })`: `vv-card` rounded-2xl p-4, header icon + small uppercase title (`text-vv-text2`), optional "Apri ›" link.

Cards (spec §Dashboard): Fase (3 steps Arrivo/Missioni/Finita, current highlighted, link Fasi, no phase buttons) · Presenti (`present/total`, bar, regole lette, last 5 with `Avatar` + time HH:mm Europe/Rome) · Da revisionare (proofs + contested; tone warn if >0 else ok) · Missioni (released/total, next title + time + "tra N min", waiting warning linking `/host/plan`, prove ultimi 15 min) · Classifica top 3 · Navetta (mode label Automatico/Andata/Ritorno/Nessuna, ritorno time, andata/ritorno counts, saliti) · Canzoni (in coda / suonate) · Carico (`LoadCard`, spans 2 columns on lg). Grid `grid gap-4 sm:grid-cols-2 lg:grid-cols-3`. Heading "Dashboard" in `font-display`.

- [ ] **Step 1: Implement** page with `Suspense` fallback (existing `PageSkeleton` style or simple text).
- [ ] **Step 2: Run** lint, tsc, `npm test` → clean.
- [ ] **Step 3: Browser check** (controller): `npm run dev`, login local host, `/host` at 1440 px and 375 px; open drawer, Escape closes; `/host/guests` shows light panel; `/host/leaderboard?proiettore=1` no menu; load chart gains a point every 10 s; console free of errors.
- [ ] **Step 4: Commit** `feat(host): VV18 dashboard`.
