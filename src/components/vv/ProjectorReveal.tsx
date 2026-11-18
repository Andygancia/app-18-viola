"use client";

import { useEffect, useState } from "react";
import { Podium } from "@/components/vv/Podium";
import type { LeaderboardRow } from "@/lib/leaderboard";
import { frozenRows, stepRevealed } from "@/lib/vv/reveal-order";

function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** Projector podium: Enter uncovers the next place (last to first), Backspace goes back one. */
export function ProjectorReveal({ rows }: { rows: LeaderboardRow[] }) {
  // The ranking at mount: it stays on screen until every place is uncovered.
  const [frozen] = useState(rows);
  const count = frozen.length;
  const [revealed, setRevealed] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTextField(e.target)) return;
      if (e.repeat) return;
      if (e.key === "Enter") {
        e.preventDefault(); // a focused "Esci" link must not navigate
        setRevealed((r) => stepRevealed(r, count, 1));
      } else if (e.key === "Backspace") {
        e.preventDefault();
        setRevealed((r) => stepRevealed(r, count, -1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count]);

  const shown = frozenRows(frozen, rows, revealed);
  const running = revealed < count;
  return (
    <>
      <Podium
        rows={shown}
        size="large"
        layout="projector"
        revealed={running ? revealed : shown.length}
      />
      {running && (
        <p aria-hidden="true" className="fixed bottom-4 right-6 font-vv-mono text-base text-vv-text2">
          Invio ▸ prossimo
        </p>
      )}
    </>
  );
}
