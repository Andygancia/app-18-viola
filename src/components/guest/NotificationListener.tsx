"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/browser";
import { ensureRealtimeAuth } from "@/lib/supabase/realtime";
import { createDebouncedRefresh, createRejoinRefresh } from "@/lib/vv/refresh-gate";
import { playSound } from "@/lib/vv/sound";
import { BonusOverlay } from "@/components/vv/BonusOverlay";
import { MalusOverlay } from "@/components/vv/MalusOverlay";
import { parseMalusNotice } from "@/lib/malus/notice";
import { enqueueBonus, parseBonusPoints, type BonusItem } from "@/lib/vv/bonus-queue";

type MalusItem = { id: number; points: number; title: string };
type Toast = { id: number; title: string; body: string };

export function NotificationListener() {
  const router = useRouter();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [bonusQueue, setBonusQueue] = useState<BonusItem[]>([]);
  const [malusQueue, setMalusQueue] = useState<MalusItem[]>([]);
  const seenMalus = useRef<Set<number>>(new Set());
  // Ids already queued or shown: a repeated realtime event never replays a pop-up.
  const seenBonus = useRef<Set<number>>(new Set());
  const subscribedOnce = useRef(false);
  const head = bonusQueue[0];
  const popBonus = useCallback(() => {
    setBonusQueue((q) => {
      if (q[0]) seenBonus.current.add(q[0].id);
      return q.slice(1);
    });
  }, []);

  const malusHead = malusQueue[0];
  const popMalus = useCallback(() => {
    setMalusQueue((q) => {
      if (q[0]) seenMalus.current.add(q[0].id);
      return q.slice(1);
    });
  }, []);

  useEffect(() => {
    const supabase = createClient();
    const timers: ReturnType<typeof setTimeout>[] = [];
    const debounced = createDebouncedRefresh(() => router.refresh());
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    // Join with the guest's token, not the anon key: RLS shows guests only their own rows.
    void ensureRealtimeAuth(supabase).then(() => {
      if (cancelled) return;
      channel = supabase
        .channel("notifications")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notifications" },
          (payload) => {
            const n = payload.new as {
              id: number;
              title: string;
              body: string;
              kind?: string;
            };
            if (n.kind === "bonus") {
              const points = parseBonusPoints(n.body);
              if (points !== null) {
                setBonusQueue((q) => enqueueBonus(q, { id: n.id, points }, seenBonus.current));
                navigator.vibrate?.(200);
                debounced.trigger();
                return;
              }
            }
            if (n.kind === "malus") {
              const parsed = parseMalusNotice(n.body);
              if (parsed) {
                setMalusQueue((q) =>
                  enqueueBonus(q, { id: n.id, ...parsed }, seenMalus.current),
                );
                navigator.vibrate?.(200);
                debounced.trigger();
                return;
              }
            }
            setToasts((t) => [...t, { id: n.id, title: n.title, body: n.body }]);
            timers.push(setTimeout(() => setToasts((t) => t.filter((x) => x.id !== n.id)), 5000));
            // Shared sound engine: silent with Audio off or before the first tap.
            playSound("notify");
            navigator.vibrate?.(200);
            debounced.trigger();
          },
        )
        .subscribe(createRejoinRefresh(() => debounced.trigger(), subscribedOnce));
    });

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      debounced.cancel();
      if (channel) supabase.removeChannel(channel);
    };
  }, [router]);

  // A malus pop-up goes first; the bonus queue waits behind it.
  const overlay = malusHead ? (
    <MalusOverlay
      key={malusHead.id}
      points={malusHead.points}
      title={malusHead.title}
      onDone={popMalus}
    />
  ) : head ? (
    <BonusOverlay key={head.id} points={head.points} onDone={popBonus} />
  ) : null;
  if (toasts.length === 0) return overlay;
  return (
    <>
      {overlay}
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
    </>
  );
}
