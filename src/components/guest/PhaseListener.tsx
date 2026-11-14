"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { nextLiveSettings, type LiveSettings } from "@/lib/live-settings";
import { createClient } from "@/lib/supabase/browser";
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

  useEffect(() => {
    let current: LiveSettings = { phase: initialPhase, leaderboardVisible: initialLeaderboardVisible };
    const supabase = createClient();
    const channel = supabase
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
            router.refresh();
          }
        },
      )
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "assignments" }, () =>
        router.refresh(),
      )
      .subscribe();
    const onVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [initialPhase, initialLeaderboardVisible, router]);

  return null;
}
