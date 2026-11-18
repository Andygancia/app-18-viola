"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { IconUnlock } from "@/components/vv/icons";
import { hasRevealed, markRevealed } from "@/lib/vv/reveal";

/** How long the intro stays before the podium shows. */
export const REVEAL_MS = 2000;

/** Fixed particle spots (percent of the screen, delay in ms): same markup on server and client. */
const DOTS: { left: number; top: number; delay: number }[] = [
  { left: 14, top: 23, delay: 0 },
  { left: 82, top: 18, delay: 250 },
  { left: 21, top: 70, delay: 500 },
  { left: 75, top: 67, delay: 150 },
  { left: 50, top: 12, delay: 400 },
  { left: 88, top: 45, delay: 650 },
];

/**
 * One-time "CLASSIFICA SBLOCCATA" intro (per device, `vv18-leaderboard-revealed`), then the
 * children. Already revealed: the children render straight away (server HTML included). The
 * children are not mounted during the intro, so they start right after it. `fresh` is true only
 * once the intro of this mount has closed (the cue for the reveal to run).
 */
export function LeaderboardReveal({ children }: { children: (fresh: boolean) => ReactNode }) {
  const [intro, setIntro] = useState(false);
  const [fresh, setFresh] = useState(false);
  // Decided once per mount (StrictMode re-runs effects; the key is already set by then).
  const decided = useRef(false);

  useLayoutEffect(() => {
    if (decided.current) return;
    decided.current = true;
    if (hasRevealed()) return;
    // Set when the intro starts: leaving mid-intro never shows it again.
    markRevealed();
    // localStorage is unknown on the server: decided after hydration, before paint.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIntro(true);
  }, []);

  const closeIntro = () => {
    setIntro(false);
    setFresh(true);
  };

  useEffect(() => {
    if (!intro) return;
    const t = setTimeout(closeIntro, REVEAL_MS);
    return () => clearTimeout(t);
  }, [intro]);

  if (!intro) return <>{children(fresh)}</>;

  return (
    <button
      type="button"
      onClick={closeIntro}
      aria-label="Classifica sbloccata: tocca per vedere il podio"
      data-testid="leaderboard-reveal"
      className="fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-vv-bg bg-[radial-gradient(circle,rgb(168_85_247/0.35),transparent_65%)] px-6 text-center text-vv-text motion-safe:animate-[vv-alarm-dark_400ms_ease-out_both]"
    >
      {DOTS.map((d, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="pointer-events-none absolute h-[5px] w-[5px] rounded-full bg-vv-lilac shadow-[0_0_8px_rgb(168_85_247)] motion-safe:animate-[vv-fade-in_600ms_ease-out_both]"
          style={{ left: `${d.left}%`, top: `${d.top}%`, animationDelay: `${d.delay}ms` }}
        />
      ))}
      <span className="relative flex flex-col items-center motion-safe:animate-[vv-fade-in_400ms_ease-out_both]">
        <IconUnlock size={64} className="text-vv-lilac" />
        <span className="mt-3.5 font-vv-mono text-[11px] tracking-[1.5px] text-vv-lilac">VV18 // SISTEMA</span>
        <span className="mt-2 font-display text-[26px] font-bold leading-tight tracking-[1px]">
          CLASSIFICA
          <br />
          SBLOCCATA
        </span>
        <span className="mt-2 text-sm text-vv-text2">Il podio sta per apparire…</span>
      </span>
    </button>
  );
}
