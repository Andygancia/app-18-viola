# Guida "Aggiungi alla Home" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On phones, when VV18 is open in a browser (not from the Home-screen icon), block every page with a full-screen guide to add it to the Home screen (iPhone and Android variants), with an emergency exit and a staff bypass.

**Architecture:** Pure decision logic in `src/lib/install/` (platform detection from user agent, gate rule, storage flags) with unit tests; a client `InstallGate` mounted once in the root layout renders the guide overlay only after mount; small client markers on `/accesso` and `/host` pages write the staff exemption.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind 4 (`vv-*` tokens), Vitest (node env unit tests).

**Spec:** `docs/superpowers/specs/2026-11-19-guida-aggiungi-home-design.md`

## Global Constraints

- All UI copy in Italian. Title "Aggiungi VV18 alla Home"; subtitle "Così ricevi gli avvisi delle missioni e la apri con un tocco."
- Emergency link "Non riesco ad aggiungerla" → confirm "Senza l'icona sulla Home non riceverai gli avvisi delle missioni. Vuoi continuare dal sito?" with buttons "Continua dal sito" and "Riprovo".
- Staff link "Sei dello staff?". Already-installed line: "Se l'hai già aggiunta, chiudi questa pagina e apri VV18 dall'icona sulla Home."
- Storage keys: `localStorage` `vv18-install-skip`, `vv18-install-exempt`; `sessionStorage` `vv18-install-staff`. Every access in try/catch; if storage is unavailable the gate still shows and the exit lasts only for the current page session (in-memory).
- Never shown: standalone (`matchMedia("(display-mode: standalone)")` or `navigator.standalone === true`), desktop, paths `/accesso`, `/accesso/*`, `/host`, `/host/*`, `/offline`.
- Gate renders nothing before mount (no hydration mismatch). Figures JSX only, `motion-safe:` animations.
- Local checks only with `npm run dev` (never `next start`). No publishing in this plan.

## Review Focus

1. **iPadOS Safari reports itself as Mac** → must be treated as iOS (reuse `isIOS(ua, maxTouchPoints)` from `src/lib/push/support.ts`). → Task 1 test.
2. **Staff bypass abuse**: `vv18-install-staff` hides the gate only on `/login`; on any other path the gate returns. → Task 1 test + Task 3 browser check.
3. **`beforeinstallprompt` fires before the gate mounts** → it must be captured by a listener installed as early as possible and kept (module-level), else Android never gets the Installa button. → Task 3.
4. **Storage blocked (private mode)**: gate still shows, exit works for the session, nothing throws. → Task 1 test (storage helpers with throwing stub).
5. **Gate must sit above the first-access tutorial and other overlays** and lock body scroll while open. → Task 3 browser check.

---

### Task 1: Decision logic

**Files:**
- Create: `src/lib/install/gate.ts`
- Test: `tests/unit/install-gate.test.ts`

**Interfaces:**
- Produces:
  - `type InstallPlatform = "ios-safari" | "ios-chrome" | "ios-other" | "android-chrome" | "android-other" | "desktop"`
  - `detectPlatform(userAgent: string, maxTouchPoints: number): InstallPlatform` — iOS via `isIOS`; on iOS: `/CriOS/` → ios-chrome; `/FxiOS|EdgiOS|Instagram|FBAN|FBAV|FB_IAB|Messenger|Line\/|Telegram|GSA\//` or no `Safari/` → ios-other; else ios-safari. `/Android/` → android-chrome when `/Chrome\//` and not `/SamsungBrowser|Firefox|EdgA|OPR|Instagram|FBAN|FBAV|; wv\)/`, else android-other. Otherwise desktop.
  - `isExemptPath(pathname: string): boolean` — `/accesso`, `/accesso/…`, `/host`, `/host/…`, `/offline` (not `/hostx`).
  - `shouldShowGate(s: { platform: InstallPlatform; standalone: boolean; pathname: string; skipped: boolean; exempt: boolean; staffPending: boolean }): boolean`
  - Storage: `readFlags(): { skipped: boolean; exempt: boolean; staffPending: boolean }`, `markSkipped(): void`, `markExempt(): void`, `markStaffPending(): void` — keys from Global Constraints, never throw.

- [ ] **Step 1: Write failing tests**: iPhone Safari UA → ios-safari; iPhone `CriOS` → ios-chrome; iPhone Instagram UA → ios-other; iPadOS UA `Macintosh` + maxTouchPoints 5 → ios-safari; same UA + 0 → desktop; Android Chrome → android-chrome; Samsung Internet → android-other; Android WebView `; wv)` → android-other; Windows Chrome → desktop. `isExemptPath`: "/accesso", "/accesso/presenti", "/host", "/host/info", "/offline" true; "/login", "/home", "/hostess" false. `shouldShowGate`: true for ios-safari,!standalone,"/login",no flags; false when standalone; false on desktop; false on "/host/info"; false when skipped; false when exempt; staffPending → false on "/login", true on "/home". Storage: with `vi.stubGlobal("localStorage", throwing stub)` `readFlags()` returns all false and `markSkipped()` does not throw (use `vi.unstubAllGlobals()` in afterEach).
- [ ] **Step 2: Run** `npm test -- tests/unit/install-gate.test.ts` → FAIL.
- [ ] **Step 3: Implement** `src/lib/install/gate.ts`.
- [ ] **Step 4: Run** → PASS; `npm test` full → PASS.
- [ ] **Step 5: Commit** `feat(install): platform detection and gate rules`.

### Task 2: Guide screens

**Files:**
- Create: `src/components/install/InstallGuideScreen.tsx`, `src/components/install/installFigures.tsx`

**Interfaces:**
- Consumes: `InstallPlatform` (Task 1).
- Produces:
  ```ts
  InstallGuideScreen(props: {
    platform: Exclude<InstallPlatform, "desktop">;
    canPrompt: boolean;            // Android: a deferred beforeinstallprompt is available
    onInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
    installed: boolean;            // appinstalled fired or prompt accepted
    onSkip: () => void;            // after the user confirms "Continua dal sito"
    onStaff: () => void;
  }): JSX.Element
  ```
  Full-screen `vv-theme` page (fixed, scrollable inside), VV18 logo, title/subtitle, then per platform (spec "Contenuto della guida"): ios-safari 3 illustrated steps (Condividi in basso → «Aggiungi alla schermata Home», «Aggiungi» → apri dall'icona) + note "Dall'icona entri con il tuo nome e PIN."; ios-chrome same with Condividi top-right in the address bar; ios-other single step "Apri questa pagina in Safari" + "Copia link" (`navigator.clipboard.writeText(location.href)`, feedback "Link copiato", fallback select-able text of the URL); android-chrome big "Installa VV18" when `canPrompt`, success "Fatto! Apri VV18 dall'icona sulla Home" when `installed`, else manual steps (menu ⋮ → «Aggiungi a schermata Home» / «Installa app» → apri dall'icona); android-other manual steps with generic "menu" + "Se non trovi la voce, apri la pagina in Chrome" + Copia link. Already-installed line under steps (iOS and Android). Footer small links "Sei dello staff?" (→ `onStaff`) and "Non riesco ad aggiungerla" (→ confirm dialog with exact copy, "Continua dal sito" → `onSkip`, "Riprovo" closes). Figures: phone-frame mocks in the style of `src/components/tutorial/figures.tsx` (reuse its exported `Phone`/`Card`/`GLOW` helpers).

- [ ] **Step 1:** Implement both files.
- [ ] **Step 2:** `npx tsc --noEmit`, `npm run lint` → clean. Optional eyeball via a temporary dev-only page deleted before commit.
- [ ] **Step 3: Commit** `feat(install): add-to-home guide screens`.

### Task 3: Gate wiring and browser check

**Files:**
- Create: `src/components/install/InstallGate.tsx`, `src/components/install/InstallExemptMarker.tsx`, `src/lib/install/prompt.ts`
- Modify: `src/app/layout.tsx` (mount `<InstallGate />` after `{children}`), `src/app/accesso/page.tsx`, `src/app/accesso/presenti/page.tsx`, `src/app/host/layout.tsx` (render `<InstallExemptMarker />`)

**Interfaces:**
- Consumes: Task 1 (`detectPlatform`, `shouldShowGate`, `readFlags`, `markSkipped`, `markExempt`, `markStaffPending`), Task 2 (`InstallGuideScreen`).
- Produces: `src/lib/install/prompt.ts` — module-level capture: `installPromptListener()` registers `beforeinstallprompt` (preventDefault, store event) and `appinstalled` once; `getDeferredPrompt()`, `subscribeInstall(cb): () => void`, `promptInstall(): Promise<"accepted"|"dismissed"|"unavailable">`. Register it at module load of `InstallGate.tsx` (client) so it runs at hydration, as early as possible.

Behaviour: `InstallGate` ("use client") uses `usePathname()`; after mount computes platform (UA + `navigator.maxTouchPoints`), standalone, flags; renders `InstallGuideScreen` in a fixed overlay with z-index above every existing overlay (check MissionAlarm, tutorial, MalusOverlay, BonusOverlay z values) and sets `document.body.style.overflow = "hidden"` while shown (restore on hide). Re-evaluates on pathname change (staff bypass ends when leaving `/login`). In-memory `skipped` fallback when storage throws. `InstallExemptMarker` calls `markExempt()` in an effect and renders null.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run build` → green.
- [ ] **Step 3: Browser check** (`npm run dev`, built-in pane visible; emulate with `resize_window` mobile preset (Android UA) and, for iPhone, override UA via DevTools-like JS is not possible — instead verify iPhone variants by temporarily forcing `platform` through a dev-only query param `?install-platform=ios-safari` read ONLY when `process.env.NODE_ENV !== "production"`; keep that param out of production code paths):
  1. Mobile `/login` (Android UA) → guide visible, login hidden behind it; desktop preset → no guide.
  2. Each platform variant renders (ios-safari, ios-chrome, ios-other, android-chrome without prompt, android-other).
  3. "Non riesco ad aggiungerla" → confirm → "Continua dal sito" → guide gone; reload → still gone. Clear storage → back.
  4. "Sei dello staff?" on `/login` → guide gone on `/login`; navigate to `/home` (or log in as a guest) → guide back.
  5. Open `/accesso` signed in as access (or `/host` as host) → no guide; afterwards `/login` → no guide (exempt).
  6. Simulated standalone (`matchMedia` stub before reload is not possible → unit test covers it; note in report).
  7. Guide sits above the first-access tutorial for a signed-in guest who hasn't done it.
- [ ] **Step 4: Commit** `feat(install): gate the browser app with the add-to-home guide`.
