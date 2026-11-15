"use client";

import { useEffect, useState } from "react";

/**
 * Largest "server clock minus phone clock" offset seen in this tab (null until the first one).
 *
 * A `serverNow` is read on the phone some time after the server wrote it, so every sample is the
 * true offset minus that delay, never more. A fresh render (page load, router.refresh) is off by
 * the network time only; a tab shown from the browser cache can carry a `serverNow` up to about
 * 60 s old. Keeping the largest sample keeps the freshest one.
 */
let bestOffset: number | null = null;

/** Records a sample and returns the offset to use. Exported for tests. */
export function noteServerOffset(sample: number): number {
  bestOffset = bestOffset === null ? sample : Math.max(bestOffset, sample);
  return bestOffset;
}

/** Test helper: forgets the samples seen so far. */
export function resetServerOffset(): void {
  bestOffset = null;
}

/**
 * Server-clock "now" in ms, ticking every second. The first render uses `serverNow` itself,
 * so server and client markup match; afterwards the phone clock runs with the server offset,
 * so a wrong phone clock, a reload or a cached tab never shifts a countdown.
 */
export function useServerNow(serverNow: string): number {
  const [nowMs, setNowMs] = useState(() => Date.parse(serverNow));

  useEffect(() => {
    noteServerOffset(Date.parse(serverNow) - Date.now());
    // Reads the shared offset on every tick: a fresher sample from another component applies too.
    const tick = () => setNowMs(Date.now() + (bestOffset ?? 0));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [serverNow]);

  return nowMs;
}
