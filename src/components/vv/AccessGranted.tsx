"use client";

import { useEffect, useRef } from "react";
import { playSound } from "@/lib/vv/sound";
import { IconCheck } from "./icons";

const DURATION_MS = 1000;

/** Full-screen "ACCESSO CONSENTITO" confirmation, shown for about a second, then onDone. */
export function AccessGranted({ onDone }: { onDone: () => void }) {
  // Latest callback without restarting the timer when the parent re-renders.
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  // Once per confirmation (the ref also survives Strict Mode's effect re-run).
  const played = useRef(false);
  useEffect(() => {
    if (played.current) return;
    played.current = true;
    playSound("access");
  }, []);

  useEffect(() => {
    const t = setTimeout(() => done.current(), DURATION_MS);
    return () => clearTimeout(t);
  }, []);

  return (
    <div
      role="status"
      aria-live="assertive"
      className="vv-theme fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 px-4 text-center"
    >
      <div className="flex flex-col items-center gap-4 motion-safe:animate-[vv-fade-in_300ms_ease-out]">
        <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-vv-violet text-vv-lilac shadow-[0_0_0_8px_rgb(168_85_247/0.12),0_0_0_16px_rgb(168_85_247/0.06)]">
          <IconCheck size={30} />
        </span>
        <p className="vv-label">ACCESSO CONSENTITO</p>
        <p className="font-display text-xl font-bold tracking-wide text-vv-text">
          Benvenuto nel sistema VV18.
        </p>
      </div>
    </div>
  );
}
