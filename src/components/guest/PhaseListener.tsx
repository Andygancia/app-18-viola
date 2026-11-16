"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { nextLiveSettings, type LiveSettings } from "@/lib/live-settings";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/browser";
import { ensureRealtimeAuth } from "@/lib/supabase/realtime";
import { createDebouncedRefresh, createRejoinRefresh, shouldRefreshOnVisible } from "@/lib/vv/refresh-gate";
import type { Phase } from "@/lib/types";

/**
 * Refreshes the guest pages (layout included: header points, Classifica tab icon) when the host
 * changes the phase or reveals/hides the leaderboard, and when a new mission is released.
 */
export function PhaseListener({
  initialPhase,
  initialLeaderboardVisible,
}: {
  initialPhase: Phase;
  initialLeaderboardVisible: boolean;
}) {
  const router = useRouter();
  // Survives effect re-runs: a re-subscribe after a phase change is not the first SUBSCRIBED.
  const subscribedOnce = useRef(false);

  useEffect(() => {
    let current: LiveSettings = { phase: initialPhase, leaderboardVisible: initialLeaderboardVisible };
    const supabase = createClient();
    const debounced = createDebouncedRefresh(() => router.refresh());
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    // Join with the guest's token, not the anon key, so RLS-protected rows reach the guest.
    void ensureRealtimeAuth(supabase).then(() => {
      if (cancelled) return;
      channel = supabase
        .channel("event-phase")
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "event_settings" },
          (payload) => {
            const next = nextLiveSettings(
              current,
              payload.new as { phase?: Phase; leaderboard_visible?: boolean },
            );
            if (next) {
              current = next;
              debounced.trigger();
            }
          },
        )
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "assignments" }, () =>
          debounced.trigger(),
        )
        .subscribe(createRejoinRefresh(() => debounced.trigger(), subscribedOnce));
    });
    // Realtime events keep the page fresh; coming back from a short hide needs no refresh.
    let hiddenAt: number | null = document.visibilityState === "hidden" ? Date.now() : null;
    const onVisible = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (shouldRefreshOnVisible(hiddenAt, Date.now())) debounced.trigger();
      hiddenAt = null;
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      cancelled = true;
      debounced.cancel();
      if (channel) supabase.removeChannel(channel);
    };
  }, [initialPhase, initialLeaderboardVisible, router]);

  return null;
}
