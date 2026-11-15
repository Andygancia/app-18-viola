"use client";

import { useEffect, useState } from "react";

/**
 * Server-clock "now" in ms, ticking every second. The first render uses `serverNow` itself,
 * so server and client markup match; afterwards the phone clock runs with the server offset,
 * so a wrong phone clock or a reload never shifts a countdown.
 */
export function useServerNow(serverNow: string): number {
  const [nowMs, setNowMs] = useState(() => Date.parse(serverNow));

  useEffect(() => {
    const offset = Date.parse(serverNow) - Date.now();
    const tick = () => setNowMs(Date.now() + offset);
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [serverNow]);

  return nowMs;
}
