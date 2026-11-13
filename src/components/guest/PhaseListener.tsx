"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";
import type { Phase } from "@/lib/types";

export function PhaseListener({ initialPhase }: { initialPhase: Phase }) {
  const router = useRouter();

  useEffect(() => {
    let current: Phase = initialPhase;
    const supabase = createClient();
    const channel = supabase
      .channel("event-phase")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "event_settings" },
        (payload) => {
          const next = (payload.new as { phase?: Phase }).phase;
          if (next && next !== current) {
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
  }, [initialPhase, router]);

  return null;
}
