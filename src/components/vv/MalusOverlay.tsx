"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { formatMalusPoints } from "@/lib/malus/notice";
import { playSound } from "@/lib/vv/sound";

/** How long the MALUS pop-up stays before it closes by itself. */
export const MALUS_OVERLAY_MS = 4000;

/**
 * Full-screen red "MALUS" pop-up for a guest who was just reported. Modal <dialog> (top layer),
 * like BonusOverlay. "Contesta" opens /malus and closes it; it also closes after 4 s.
 */
export function MalusOverlay({
  points,
  title,
  onDone,
}: {
  points: number;
  title: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const played = useRef(false);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });

  useEffect(() => {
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
      playSound("notify");
    }
    const t = setTimeout(() => doneRef.current(), MALUS_OVERLAY_MS);
    return () => clearTimeout(t);
  }, []);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onDone();
      }}
      data-testid="malus-overlay"
      aria-live="assertive"
      className="fixed inset-0 z-[100] m-0 h-dvh max-h-none w-full max-w-none flex-col items-center justify-center gap-6 overflow-hidden border-0 bg-vv-bg bg-[radial-gradient(circle,rgb(255_102_122/0.35),transparent_65%)] p-6 text-center text-vv-text open:flex"
    >
      <div className="motion-safe:animate-[vv-fade-in_300ms_ease-out_both]">
        <p className="font-vv-mono text-[13px] tracking-widest text-vv-ko">MALUS</p>
        <p className="mt-3 font-display text-[44px] font-bold uppercase leading-tight text-vv-ko">
          {formatMalusPoints(points)} PUNTI
        </p>
        <p className="mt-2 break-words text-lg text-vv-text">{title}</p>
      </div>
      <button
        type="button"
        onClick={() => {
          router.push("/malus");
          onDone();
        }}
        className="vv-btn"
      >
        Contesta
      </button>
    </dialog>
  );
}
