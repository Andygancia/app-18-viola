# Task 3 report
Implemented GuestLeaderboard (new), LeaderboardReveal now takes `(fresh) => ReactNode` (fresh true only after the intro closes; closeIntro shared by timer and tap), guest page uses GuestLeaderboard. Timer per step uses revealDelayMs(count - revealed); pointerdown on window skips only while running; scroll follows the newest place (1st -> top). Uses isReducedMotion (real name). Verified: tsc, lint, npm test green. Browser check left to controller.
Files: src/components/vv/GuestLeaderboard.tsx, src/components/vv/LeaderboardReveal.tsx, src/app/(guest)/leaderboard/page.tsx

## Fix round 1
GuestLeaderboard now passes `revealed < count ? revealed : shown.length` to Podium (was Math.max with frozen length, which hid nothing). Ran: npx tsc --noEmit, npm run lint (clean), npm test (57 files, 401 tests passing).
