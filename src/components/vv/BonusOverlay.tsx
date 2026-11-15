"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { playSound } from "@/lib/vv/sound";

/** How long the BONUS pop-up stays before it closes by itself. */
export const BONUS_OVERLAY_MS = 3000;

/** Fixed particle layout (angle in degrees, distance in px, delay in ms, size in px): same markup on server and client. */
const PARTICLES: {
  angle: number;
  dist: number;
  delay: number;
  size: number;
}[] = [
  { angle: 0, dist: 150, delay: 0, size: 6 },
  { angle: 25, dist: 120, delay: 120, size: 4 },
  { angle: 50, dist: 170, delay: 60, size: 5 },
  { angle: 80, dist: 140, delay: 200, size: 4 },
  { angle: 110, dist: 180, delay: 30, size: 6 },
  { angle: 140, dist: 125, delay: 160, size: 4 },
  { angle: 165, dist: 160, delay: 90, size: 5 },
  { angle: 195, dist: 135, delay: 240, size: 4 },
  { angle: 220, dist: 175, delay: 10, size: 6 },
  { angle: 250, dist: 130, delay: 140, size: 4 },
  { angle: 275, dist: 165, delay: 70, size: 5 },
  { angle: 300, dist: 120, delay: 220, size: 4 },
  { angle: 325, dist: 180, delay: 40, size: 6 },
  { angle: 345, dist: 140, delay: 180, size: 4 },
];

function particleStyle(p: (typeof PARTICLES)[number]): CSSProperties {
  const rad = (p.angle * Math.PI) / 180;
  return {
    width: p.size,
    height: p.size,
    animationDelay: `${p.delay}ms`,
    "--dx": `${Math.round(Math.cos(rad) * p.dist)}px`,
    "--dy": `${Math.round(Math.sin(rad) * p.dist)}px`,
  } as CSSProperties;
}

/**
 * Full-screen "BONUS" pop-up for a guest. It is a modal <dialog> so it sits in the top layer,
 * above toasts and above MissionAlarm's own modal dialog. Closes after 3 s or on tap.
 */
export function BonusOverlay({ points, onDone }: { points: number; onDone: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const played = useRef(false);
  const mountedAt = useRef(0);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });

  useEffect(() => {
    mountedAt.current = performance.now();
    const d = ref.current;
    if (d && !d.open) {
      try {
        d.showModal();
      } catch {
        d.setAttribute("open", ""); // fixed + z-[100] is the fallback
      }
    }
    if (!played.current) {
      played.current = true;
      playSound("success");
    }
    const t = setTimeout(() => doneRef.current(), BONUS_OVERLAY_MS);
    return () => clearTimeout(t);
  }, []);

  return (
    <dialog
      ref={ref}
      onClick={() => {
        if (performance.now() - mountedAt.current > 400) onDone();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onDone();
      }}
      data-testid="bonus-overlay"
      aria-live="assertive"
      className="fixed inset-0 z-[100] m-0 h-dvh max-h-none w-full max-w-none flex-col items-center justify-center overflow-hidden border-0 bg-vv-bg bg-[radial-gradient(circle,rgb(168_85_247/0.35),transparent_65%)] p-6 text-center text-vv-text open:flex"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-1/2 hidden motion-safe:block"
      >
        {PARTICLES.map((p, i) => (
          <span
            key={i}
            className="absolute -translate-1/2 rounded-full bg-vv-violet opacity-0 shadow-[0_0_10px_rgb(168_85_247/0.8)] motion-safe:animate-[vv-particle_1600ms_ease-out_both]"
            style={particleStyle(p)}
          />
        ))}
      </div>
      <div className="relative motion-safe:animate-[vv-fade-in_300ms_ease-out_both]">
        <p className="font-vv-mono text-[13px] tracking-widest text-vv-lilac">BONUS</p>
        <p className="mt-3 font-display text-[44px] font-bold uppercase leading-tight text-vv-text">
          +{points} PUNTI
        </p>
      </div>
    </dialog>
  );
}
