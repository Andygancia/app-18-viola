"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";

type Toast = { id: number; title: string; body: string };

function createAudioContext(): AudioContext | null {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    return Ctx ? new Ctx() : null;
  } catch {
    return null;
  }
}

function ding(ctx: AudioContext) {
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  } catch {
    // Sound is optional.
  }
}

export function NotificationListener() {
  const router = useRouter();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => {
    // One shared context, created and resumed inside the first user gesture (iOS needs this).
    const mark = () => {
      if (!audio.current) audio.current = createAudioContext();
      void audio.current?.resume().catch(() => {});
    };
    window.addEventListener("pointerdown", mark, { once: true });
    window.addEventListener("keydown", mark, { once: true });

    const supabase = createClient();
    const timers: ReturnType<typeof setTimeout>[] = [];
    const channel = supabase
      .channel("notifications")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications" },
        (payload) => {
          const n = payload.new as { id: number; title: string; body: string };
          setToasts((t) => [...t, { id: n.id, title: n.title, body: n.body }]);
          timers.push(setTimeout(() => setToasts((t) => t.filter((x) => x.id !== n.id)), 5000));
          if (audio.current) ding(audio.current);
          navigator.vibrate?.(200);
          router.refresh();
        },
      )
      .subscribe();

    return () => {
      window.removeEventListener("pointerdown", mark);
      window.removeEventListener("keydown", mark);
      timers.forEach(clearTimeout);
      void audio.current?.close().catch(() => {});
      audio.current = null;
      supabase.removeChannel(channel);
    };
  }, [router]);

  if (toasts.length === 0) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-2 z-50 mx-auto flex w-full max-w-sm flex-col gap-2 px-4"
    >
      {toasts.map((t) => (
        <div key={t.id} className="rounded-xl bg-zinc-900 p-3 text-white shadow-lg">
          <p className="font-semibold">{t.title}</p>
          <p className="text-sm">{t.body}</p>
        </div>
      ))}
    </div>
  );
}
