"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";
import { playSound } from "@/lib/vv/sound";

type Toast = { id: number; title: string; body: string };

export function NotificationListener() {
  const router = useRouter();
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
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
          // Shared sound engine: silent with Audio off or before the first tap.
          playSound("notify");
          navigator.vibrate?.(200);
          router.refresh();
        },
      )
      .subscribe();

    return () => {
      timers.forEach(clearTimeout);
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
