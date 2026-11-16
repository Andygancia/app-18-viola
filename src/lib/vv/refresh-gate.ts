/** Trailing debounce: bursts of realtime events collapse into one refresh, `waitMs` after the last. */
export function createDebouncedRefresh(
  refresh: () => void,
  waitMs = 500,
): { trigger(): void; cancel(): void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    trigger() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        refresh();
      }, waitMs);
    },
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

/** Refresh on returning to the tab only if it was hidden for more than `minHiddenMs`. */
export function shouldRefreshOnVisible(
  hiddenAt: number | null,
  now: number,
  minHiddenMs = 30000,
): boolean {
  return hiddenAt !== null && now - hiddenAt > minHiddenMs;
}

/** Polling tick gate: with `pauseWhenHidden`, a hidden page skips the refresh. */
export function shouldAutoRefresh(pauseWhenHidden: boolean, visibility: string): boolean {
  return !pauseWhenHidden || visibility === "visible";
}
