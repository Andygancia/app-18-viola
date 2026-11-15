# VV18 Sounds & Reduced Motion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- Five short synthesized sounds plus alarm vibration, gated by the existing Audio toggle.
- An "Animazioni ridotte" toggle that overrides the OS reduced-motion setting across the whole guest UI.

**Architecture:**
- **Sound engine:** `src/lib/vv/sound.ts` is a lazy Web Audio context, unlocked on the first user gesture. Its recipes are copied from the approved test page. It never throws, plays nothing when audio is off or still locked, and is called from the existing components.
- **Reduced motion:** the preference is a `localStorage` key that a tiny inline script in the root layout applies as `data-motion="reduced"` on `<html>` before paint. Tailwind's `motion-safe` variant is redefined in `globals.css` so every existing `motion-safe:` class also honours the attribute, with no file-by-file sweep. JS-driven animations check the same preference through a helper.

**Tech Stack:** Next.js 16.4.6, Tailwind CSS 4.3 (`@custom-variant`), Web Audio API, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-15-vv18-suoni-motion-design.md`. The sound recipes are in `.superpowers/brainstorm/piece6/vv18-suoni.html` (functions `tone` and `S`); copy them exactly.

## Global Constraints

- **Sound names:** `alarm`, `collective`, `success`, `expired`, `access`.
- **Recipes:** frequencies, timings, waveforms and gains exactly as in the test page.
- **Gating:**
  - Play only when `getAudioPref() === "on"` (`src/lib/vv/audio.ts`) and the context is unlocked.
  - Unlock on the first `pointerdown`/`keydown` anywhere: create or resume the AudioContext inside that gesture.
  - Any error is swallowed.
- **Vibration:** `navigator.vibrate?.([200, 100, 200])` on the mission alarm only. It is independent of the audio pref and wrapped in try/catch.
- **Where each sound plays:**

  | Sound | Trigger |
  |---|---|
  | `alarm` or `collective` | MissionAlarm opening, by the shown mission's kind: `group` → `collective`, otherwise `alarm`. Once per opening. |
  | `success` | When ProofSuccess mounts, for both the approved and pending variants. |
  | `expired` | When MiniTimer enters "TEMPO SCADUTO" (once per expired mission). Also when the proof flow gets the server error `expired`. |
  | `access` | When AccessGranted mounts. |

  NotificationListener's existing `ding` is replaced by the engine (it can keep its own short ding recipe inside the engine as `notify`). It respects the pref and the unlock.
- **Motion:**
  - `localStorage` key `vv18-motion`: value `"reduced"`, `"full"`, or absent, which means follow the OS.
  - The root layout gets an inline script (before paint) that sets `document.documentElement.dataset.motion = "reduced"` when the key is `"reduced"`, or when the key is absent and `matchMedia("(prefers-reduced-motion: reduce)")` matches. For `"full"` it sets `data-motion="full"`.
  - In `globals.css`, redefine the variant: `@custom-variant motion-safe (&:where(html:not([data-motion="reduced"]) *));`. With the attribute always set by the script, this replaces the media query. Make sure the OS preference is still honoured when JS is disabled, e.g. by combining with `@media (prefers-reduced-motion: no-preference)` unless `data-motion="full"`. Pick a correct combination and document it.
  - Helper `isReducedMotion(): boolean` in `src/lib/vv/motion.ts`, reading the `<html>` attribute.
- **Settings toggle:**
  - SettingsSheet gets the row "Animazioni ridotte", placed right after "Audio".
  - Its initial state comes from the current attribute.
  - Toggling sets the key and the attribute immediately.
  - Same row style as the Audio toggle.
- **Copy (Italian, exact):** "Animazioni ridotte".
- **Never throw**, never break SSR or hydration. The inline script must be tiny, CSP-safe for this app, and must not cause a hydration warning: use `suppressHydrationWarning` on `<html>` if needed.
- **Command prefix:** `export PATH="$HOME/.local/node/bin:/Applications/Docker.app/Contents/Resources/bin:$PATH"; export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"`
- **Commit trailer:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`

## Review Focus

- **Audio off:** no sound at all, but vibration still happens on alarms (Android).
- **Before any tap:** an alarm arriving on a freshly opened page plays nothing and raises no error. After the first tap, later events play.
- **Repeated refreshes:** AutoRefresh and `router.refresh` don't replay sounds. Each sound plays once per event.
- **Reduced motion:** with "Animazioni ridotte" on, these become static: the alarm glitch, the particles (success, final screen, reveal), the podium entrance, the pulses, and the skeleton pulse. The timed screens still last their durations.
- **Host pages:** they are unaffected, apart from honouring `motion-safe` where they use it.

---

### Task 1: Sound engine and hooks

**Files:**
- Create: `src/lib/vv/sound.ts`
- Modify:
  - `src/components/vv/MissionAlarm.tsx`
  - `src/components/vv/ProofSuccess.tsx`
  - `src/components/vv/MiniTimer.tsx`
  - `src/components/vv/ProofAction.tsx` (expired error)
  - `src/components/vv/AccessGranted.tsx`
  - `src/components/guest/NotificationListener.tsx`
  - the guest layout or a small client component that installs the unlock listener once (e.g. `src/components/vv/SoundUnlock.tsx` mounted in the root layout or the `(guest)` layout plus login)
- Test: `tests/unit/sound.test.ts`

**Interfaces:**
- `playSound(name: "alarm" | "collective" | "success" | "expired" | "access" | "notify"): void`
- `installSoundUnlock(): () => void`, which adds the gesture listeners and returns a cleanup
- `vibrateAlarm(): void`

Steps:

- [ ] **Step 1: Write failing unit tests** with a stubbed `window.AudioContext` that records oscillator starts:
  - `playSound` does nothing when the pref is off;
  - it does nothing before unlock;
  - after a simulated unlock it schedules the oscillators of the recipe (e.g. `alarm` creates 4 tones);
  - it never throws when AudioContext is missing;
  - `vibrateAlarm` calls `navigator.vibrate` with `[200,100,200]` and is safe when it's missing.
- [ ] **Step 2: Implement** the engine and the hooks (once per event: use refs, and key the play on the event id where needed).
- [ ] **Step 3: Verify.** Run `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run test:int` (re-run waves/notifications alone if they flake; don't run it concurrently with a build) and `npx next build`. In the browser, check that a tap then an alarm plays the sound.
- [ ] **Step 4: Commit** with message `feat(vv18): synthesized sounds and alarm vibration`.

### Task 2: Reduced motion preference and toggle

**Files:**
- Create: `src/lib/vv/motion.ts`
- Modify:
  - `src/app/layout.tsx` (inline script)
  - `src/app/globals.css` (custom variant)
  - `src/components/vv/SettingsSheet.tsx` (toggle row)
  - any JS-driven animation that doesn't go through `motion-safe:` classes, so it checks `isReducedMotion()` (grep the vv components)
- Test: `tests/unit/motion.test.ts`

**Interfaces:**
- `getMotionPref(): "reduced" | "full" | null`
- `setMotionPref(v: "reduced" | "full"): void`, which also updates the attribute
- `isReducedMotion(): boolean`
- `resolveMotion(pref, osReduced: boolean): "reduced" | "full"`, a pure function tested for all combinations

Steps:

- [ ] **Step 1: Write failing tests** for `resolveMotion` and for get/set with storage stubs, including storage that throws.
- [ ] **Step 2: Implement** the script, the CSS variant, the helper and the toggle.
- [ ] **Step 3: Verify.** Run tsc, lint, both suites and build. In the browser, toggle the setting and check:
  - the skeleton pulse, the alarm glitch and the podium entrance stop;
  - reloading keeps the choice;
  - there is no hydration warning in the console;
  - host pages are unaffected.
- [ ] **Step 4: Commit** with message `feat(vv18): Animazioni ridotte toggle`.

### Task 3: Ship

- [ ] Merge to main and push (no migration).
