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
import { VOTE_EVENT } from "@/components/vv/VoteOverlay";
import { parseMalusNotice } from "@/lib/malus/notice";
import { enqueueBonus, parseBonusPoints, type BonusItem } from "@/lib/vv/bonus-queue";
import { setMalusPending } from "@/lib/vv/malus-gate";
import { markSeenMalus, readSeenMalus, unseenMalus, type MalusItem } from "@/lib/vv/seen-malus";

type Toast = { id: number; title: string; body: string };
type MalusNotif = { id: number; kind: string | null; body: string; created_at: string };

export function NotificationListener({ initialNotifications }: { initialNotifications: MalusNotif[] }) {
  const router = useRouter();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [bonusQueue, setBonusQueue] = useState<BonusItem[]>([]);
  const [malusQueue, setMalusQueue] = useState<MalusItem[]>([]);
  const seenMalus = useRef<Set<number>>(new Set());
  // Mirror of the malus queue's ids, read and written synchronously: the gate and the toast
  // holding must not wait for a render (the realtime handler's closure never sees new state).
  const queuedMalus = useRef<Set<number>>(new Set());
  // Toasts that arrived while a malus was queued: shown, with their 5 s timer, once it empties.
  const heldToasts = useRef<Toast[]>([]);
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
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

  const showToasts = useCallback((list: Toast[]) => {
    if (list.length === 0) return;
    setToasts((t) => [...t, ...list]);
    for (const toast of list) {
      const timer = setTimeout(() => {
        timers.current.delete(timer);
        setToasts((t) => t.filter((x) => x.id !== toast.id));
      }, 5000);
      timers.current.add(timer);
    }
  }, []);

  /** Queues a malus not shown yet and raises the gate at once, ahead of MissionAlarm's effects. */
  const enqueueMalus = useCallback((item: MalusItem) => {
    if (seenMalus.current.has(item.id) || queuedMalus.current.has(item.id)) return;
    queuedMalus.current.add(item.id);
    setMalusPending(true);
    setMalusQueue((q) => enqueueBonus(q, item, seenMalus.current));
  }, []);

  const malusHead = malusQueue[0];
  // By id and idempotent: OK and the dialog's cancel event may both land here.
  const popMalus = useCallback(
    (id: number) => {
      if (!queuedMalus.current.delete(id)) return;
      seenMalus.current.add(id);
      markSeenMalus([id]);
      setMalusQueue((q) => q.filter((m) => m.id !== id));
      if (queuedMalus.current.size === 0) {
        setMalusPending(false);
        const held = heldToasts.current;
        heldToasts.current = [];
        showToasts(held);
      }
    },
    [showToasts],
  );

  // Unmount: lower the gate and drop pending toast timers.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      setMalusPending(false);
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);

  // Malus that arrived while the app was closed. Re-run on every new prop, not only on mount:
  // a PWA back from the background does not remount, its rejoin refresh brings new props.
  useEffect(() => {
    for (const item of unseenMalus(initialNotifications, readSeenMalus())) enqueueMalus(item);
    // Unconditional: on a StrictMode remount every item is already queued.
    setMalusPending(queuedMalus.current.size > 0);
  }, [initialNotifications, enqueueMalus]);

  useEffect(() => {
    const supabase = createClient();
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
            // A vote that just opened: VoteOverlay shows it (with its own sound), no toast here.
            if (n.kind === "vote") {
              window.dispatchEvent(new Event(VOTE_EVENT));
              debounced.trigger();
              return;
            }
            if (n.kind === "malus") {
              const parsed = parseMalusNotice(n.body);
              if (parsed) {
                enqueueMalus({ id: n.id, ...parsed });
                navigator.vibrate?.(200);
                debounced.trigger();
                return;
              }
            }
            const toast = { id: n.id, title: n.title, body: n.body };
            // Held behind a queued malus; toasts already on screen stay.
            if (queuedMalus.current.size > 0) heldToasts.current.push(toast);
            else showToasts([toast]);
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
      debounced.cancel();
      if (channel) supabase.removeChannel(channel);
    };
  }, [router, enqueueMalus, showToasts]);

  // A malus pop-up goes first; the bonus queue waits behind it.
  const overlay = malusHead ? (
    <MalusOverlay
      key={malusHead.id}
      points={malusHead.points}
      title={malusHead.title}
      onDone={() => popMalus(malusHead.id)}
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
