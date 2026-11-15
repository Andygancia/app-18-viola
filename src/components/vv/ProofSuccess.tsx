"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import type { SubmissionStatus } from "@/lib/missions/submit";
import { playSound } from "@/lib/vv/sound";

/** How long the success screen stays before the flow moves on to Home. */
export const PROOF_SUCCESS_MS = 2000;

/** Fixed particle layout (angle in degrees, distance in px, delay in ms, size in px): same markup on server and client. */
const PARTICLES: { angle: number; dist: number; delay: number; size: number }[] = [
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
 * Full-screen "proof sent" moment: violet particles (motion-safe only) around the outcome.
 * Auto-approved: "MISSIONE COMPLETATA" + "+N PT"; manual review: "PROVA TRASMESSA" + "+N PT IN ATTESA".
 * The caller moves on after PROOF_SUCCESS_MS; with reduced motion the text simply stays that long.
 */
export function ProofSuccess({ status, points }: { status: SubmissionStatus; points: number }) {
  const approved = status === "approved";
  // Once per success screen (the ref also survives Strict Mode's effect re-run).
  const played = useRef(false);
  useEffect(() => {
    if (played.current) return;
    played.current = true;
    playSound("success");
  }, []);
  return (
    <div
      className="fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden bg-vv-bg bg-[radial-gradient(circle,rgb(168_85_247/0.35),transparent_65%)] px-6 text-center text-vv-text"
      data-testid="proof-success"
      data-status={status}
      role="status"
      aria-live="assertive"
    >
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 hidden motion-safe:block">
        {PARTICLES.map((p, i) => (
          <span
            key={i}
            className="absolute -translate-1/2 rounded-full bg-vv-violet opacity-0 shadow-[0_0_10px_rgb(168_85_247/0.8)] motion-safe:animate-[vv-particle_1600ms_ease-out_both]"
            style={particleStyle(p)}
          />
        ))}
      </div>
      <div className="relative motion-safe:animate-[vv-fade-in_300ms_ease-out_both]">
        <p className="font-vv-mono text-[11px] tracking-[1.5px] text-vv-lilac">
          {approved ? "TRASMISSIONE COMPLETATA" : "IN ATTESA DI APPROVAZIONE"}
        </p>
        <p className="my-2.5 font-display text-[26px] font-bold uppercase leading-tight tracking-[1px]">
          {approved ? (
            <>
              MISSIONE
              <br />
              COMPLETATA
            </>
          ) : (
            <>
              PROVA
              <br />
              TRASMESSA
            </>
          )}
        </p>
        <p
          className={`font-display font-bold ${approved ? "text-[40px] text-vv-ok" : "text-[30px] text-vv-warn"}`}
        >
          {approved ? `+${points} PT` : `+${points} PT IN ATTESA`}
        </p>
      </div>
    </div>
  );
}
