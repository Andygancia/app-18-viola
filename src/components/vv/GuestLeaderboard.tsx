"use client";

import { useEffect, useState } from "react";
import { LeaderboardReveal } from "@/components/vv/LeaderboardReveal";
import { Podium } from "@/components/vv/Podium";
import type { LeaderboardRow } from "@/lib/leaderboard";
import { isReducedMotion } from "@/lib/vv/motion";
import { frozenRows, revealDelayMs, stepRevealed } from "@/lib/vv/reveal-order";

type Rows = LeaderboardRow[];

/** Brings the newly uncovered place into view; the winner scrolls the page to the top. */
function showPosition(position: number) {
  if (position === 1) {
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  const el =
    document.querySelector(`[data-testid="rank-${position}"]`) ??
    document.querySelector(`[data-testid="podium-${position}"]`);
  el?.scrollIntoView({ block: "center", behavior: "smooth" });
}

function RevealingPodium({ rows, currentUserId, fresh }: { rows: Rows; currentUserId?: string; fresh: boolean }) {
  // The ranking at the moment the reveal starts: it stays on screen until every place is uncovered.
  const [frozen] = useState(rows);
  const count = frozen.length;
  // Only a fresh mount (intro just closed) animates, and never with reduced motion.
  const [revealed, setRevealed] = useState<number | undefined>(() =>
    fresh && count > 0 && !isReducedMotion() ? 0 : undefined,
  );
  const running = revealed !== undefined && revealed < count;

  // One timer per step: wait for the next place, then uncover it.
  useEffect(() => {
    if (revealed === undefined || revealed >= count) return;
    const t = setTimeout(() => setRevealed((r) => stepRevealed(r ?? 0, count, 1)), revealDelayMs(count - revealed));
    return () => clearTimeout(t);
  }, [revealed, count]);

  // A tap anywhere skips to the full ranking; listening only while the reveal runs.
  useEffect(() => {
    if (!running) return;
    const skip = () => setRevealed(count);
    window.addEventListener("pointerdown", skip);
    return () => window.removeEventListener("pointerdown", skip);
  }, [running, count]);

  // Follow the reveal: the newest uncovered place comes into view.
  useEffect(() => {
    if (revealed === undefined || revealed === 0) return;
    showPosition(count - revealed + 1);
  }, [revealed, count]);

  const shown = frozenRows(frozen, rows, revealed ?? count);
  return (
    <Podium
      rows={shown}
      currentUserId={currentUserId}
      revealed={revealed === undefined ? undefined : revealed < count ? revealed : shown.length}
    />
  );
}

/** Guest podium: after the one-time intro, places are uncovered from last to first. */
export function GuestLeaderboard({ rows, currentUserId }: { rows: Rows; currentUserId?: string }) {
  return (
    <LeaderboardReveal>
      {(fresh) => <RevealingPodium rows={rows} currentUserId={currentUserId} fresh={fresh} />}
    </LeaderboardReveal>
  );
}
