"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { shouldAutoRefresh, shouldRefreshOnVisible } from "@/lib/vv/refresh-gate";

/**
 * Polls with router.refresh(). With `pauseWhenHidden` (guest leaderboard) a hidden page skips the
 * tick and, on becoming visible, refreshes only if it was hidden for more than 30 s.
 */
export function AutoRefresh({
  seconds = 30,
  pauseWhenHidden = false,
}: {
  seconds?: number;
  pauseWhenHidden?: boolean;
}) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (shouldAutoRefresh(pauseWhenHidden, document.visibilityState)) router.refresh();
    }, seconds * 1000);
    if (!pauseWhenHidden) return () => clearInterval(t);
    let hiddenAt: number | null = document.visibilityState === "hidden" ? Date.now() : null;
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (shouldRefreshOnVisible(hiddenAt, Date.now())) router.refresh();
      hiddenAt = null;
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [router, seconds, pauseWhenHidden]);
  return null;
}
