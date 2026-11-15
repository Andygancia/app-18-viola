"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useServerNow } from "@/lib/client/use-server-now";
import { activeMissions, formatClock, timerStage, type TimerStage } from "@/lib/missions/active";
import type { MissionCard } from "@/lib/missions/load";
import { playSound } from "@/lib/vv/sound";

/** How long "TEMPO SCADUTO" stays before the timer moves on to the next mission. */
const EXPIRED_SHOW_MS = 2000;
/** A mission that ran out longer ago than this (e.g. before the page loaded) is not announced. */
const EXPIRED_LOOKBACK_MS = 5000;

/** Border, colour and pulse per stage; pulses are a soft glow, motion-safe only. */
const STAGE_LOOK: Record<TimerStage, string> = {
  normal: "border-vv-violet text-vv-text",
  warn: "border-vv-warn text-vv-warn shadow-[0_0_12px_rgb(255_189_105/0.35)] motion-safe:animate-[vv-glow-warn_2.4s_ease-in-out_infinite]",
  danger:
    "border-vv-ko text-vv-ko shadow-[0_0_16px_rgb(255_102_122/0.5)] motion-safe:animate-[vv-glow-ko_1.2s_ease-in-out_infinite]",
  final:
    "border-vv-ko text-vv-ko shadow-[0_0_16px_rgb(255_102_122/0.5)] motion-safe:animate-[vv-glow-ko_1.2s_ease-in-out_infinite]",
  expired: "border-vv-ko text-vv-ko",
};

/** Expired missions already announced with a sound on this page load, across remounts. */
const soundedExpired = new Set<number>();

/** The latest open, switched-on timed mission that ran out within the lookback window. */
function justExpired(missions: MissionCard[], nowMs: number): MissionCard | null {
  let found: MissionCard | null = null;
  for (const m of missions) {
    if (!m.expiresAt || !m.active || (m.status !== "todo" && m.status !== "rejected")) continue;
    const since = nowMs - Date.parse(m.expiresAt);
    if (since < 0 || since >= EXPIRED_LOOKBACK_MS) continue;
    if (!found || Date.parse(m.expiresAt) > Date.parse(found.expiresAt!)) found = m;
  }
  return found;
}

/**
 * Sticky strip with the countdown of the most urgent timed active mission.
 * When it runs out it shows "TEMPO SCADUTO" for about 2 s, then the next one (or nothing).
 */
export function MiniTimer({ missions, serverNow }: { missions: MissionCard[]; serverNow: string }) {
  const router = useRouter();
  const nowMs = useServerNow(serverNow);
  // "TEMPO SCADUTO" is held for EXPIRED_SHOW_MS from the moment it first shows, whatever the
  // tick phase or a refresh re-syncing the clock. Adjusting state during render is the React
  // pattern for state derived from changing input.
  const candidate = justExpired(missions, nowMs);
  const [hold, setHold] = useState<{ id: number; until: number } | null>(null);
  if (candidate && hold?.id !== candidate.assignmentId) {
    setHold({ id: candidate.assignmentId, until: nowMs + EXPIRED_SHOW_MS });
  }
  const expired = candidate && hold?.id === candidate.assignmentId && nowMs < hold.until ? candidate : null;
  const current = expired ? null : (activeMissions(missions, nowMs).find((m) => m.expiresAt) ?? null);

  // Once per expired mission, reload the server data so the counters and the card follow,
  // and play the "time's up" sound (once per mission even if Home is left and reopened).
  const refreshed = useRef(new Set<number>());
  const expiredId = expired?.assignmentId ?? null;
  useEffect(() => {
    if (expiredId === null) return;
    if (!soundedExpired.has(expiredId)) {
      soundedExpired.add(expiredId);
      playSound("expired");
    }
    if (refreshed.current.has(expiredId)) return;
    refreshed.current.add(expiredId);
    router.refresh();
  }, [expiredId, router]);

  if (!expired && !current) return null;

  const remaining = current ? Date.parse(current.expiresAt!) - nowMs : 0;
  const stage = expired ? "expired" : timerStage(remaining);

  return (
    <div
      className={`sticky top-[max(8px,env(safe-area-inset-top))] z-20 flex min-h-11 items-center justify-between gap-3 rounded-xl border bg-vv-card2 px-3 py-2 font-vv-mono text-xs tracking-[1.5px] transition-colors ${STAGE_LOOK[stage]}`}
      data-stage={stage}
      data-testid="mini-timer"
    >
      {expired ? (
        <p role="status" className="w-full text-center font-semibold">
          TEMPO SCADUTO
        </p>
      ) : (
        <>
          <p className="min-w-0 truncate">
            MISSIONE ATTIVA<span className="sr-only">: {current!.title}</span>
          </p>
          <p
            role="timer"
            className={`shrink-0 tabular-nums ${stage === "final" ? "text-[17px] font-semibold" : ""}`}
          >
            {formatClock(remaining)}
          </p>
        </>
      )}
    </div>
  );
}
