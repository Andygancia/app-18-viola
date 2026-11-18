"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { formatMalusPoints } from "@/lib/malus/notice";
import { playSound } from "@/lib/vv/sound";

// Ignore OK/Contesta taps right after mount: a double-tap on OK would otherwise dismiss the next queued malus unseen.
export const MALUS_CLICK_GUARD_MS = 500;

/**
 * Full-screen red "MALUS" pop-up for a guest who was just reported. Modal <dialog> (top layer),
 * like BonusOverlay. It stays until the guest taps "OK" (or presses Escape); "Contesta" opens /malus
 * and closes it.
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
  const readyAt = useRef(0);

  useEffect(() => {
    readyAt.current = Date.now() + MALUS_CLICK_GUARD_MS;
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
  }, []);

  const guarded = (fn: () => void) => () => {
    if (Date.now() < readyAt.current) return;
    fn();
  };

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
      <div className="flex w-full max-w-xs flex-col gap-3">
        <button type="button" autoFocus onClick={guarded(onDone)} className="vv-btn w-full">
          OK
        </button>
        <button
          type="button"
          onClick={guarded(() => {
            router.push("/malus");
            onDone();
          })}
          className="vv-btn-quiet w-full"
        >
          Contesta
        </button>
      </div>
    </dialog>
  );
}
