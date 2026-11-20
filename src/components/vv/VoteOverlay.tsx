"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { castVote, fetchOpenVotes } from "@/app/(guest)/vote-actions";
import { useServerNow } from "@/lib/client/use-server-now";
import { formatClock } from "@/lib/missions/active";
import type { OpenVote, VoteAnswer } from "@/lib/missions/vote";
import { getMalusPending, subscribeMalusPending } from "@/lib/vv/malus-gate";
import { playSound } from "@/lib/vv/sound";
import { nextVote } from "@/lib/vv/vote-queue";

// Ignore taps right after the pop-up opens: a tap meant for the page behind must not cast a vote.
const VOTE_CLICK_GUARD_MS = 500;
// How long "Voto inviato ✓" stays before the next vote (or the pop-up closes).
const SENT_MS = 1000;

/** Fired by NotificationListener when a "Votazione!" notification arrives. */
export const VOTE_EVENT = "vv18-vote";

// Polls whose sound already played in this tab: a remount never replays it.
const announced = new Set<number>();

/**
 * Full-screen vote pop-up: the votes this guest still has to answer, one at a time, the one
 * closing first on top. Loads them on mount, when the app comes back to the foreground and when
 * a vote notification arrives. Waits behind a queued malus pop-up.
 */
export function VoteOverlay({ serverNow }: { serverNow: string }) {
  const nowMs = useServerNow(serverNow);
  const [votes, setVotes] = useState<OpenVote[]>([]);
  const [answered, setAnswered] = useState<Set<number>>(() => new Set());
  // The poll on screen, once opened: a malus arriving later stacks on top instead of closing it.
  const [openId, setOpenId] = useState<number | null>(null);
  const malusPending = useSyncExternalStore(subscribeMalusPending, getMalusPending, () => false);

  const load = useCallback(async () => {
    try {
      setVotes(await fetchOpenVotes());
    } catch {
      // Offline or server error: keep what is there, the next trigger retries.
    }
  }, []);

  useEffect(() => {
    // Syncing with the server: setVotes runs only after the fetch resolves, never synchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    const onVote = () => void load();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(VOTE_EVENT, onVote);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(VOTE_EVENT, onVote);
    };
  }, [load]);

  const done = useCallback((pollId: number) => {
    setAnswered((s) => new Set(s).add(pollId));
  }, []);

  const current = nextVote(votes, answered, nowMs);
  if (!current || (malusPending && openId !== current.pollId)) return null;
  return (
    <VoteDialog
      key={current.pollId}
      vote={current}
      nowMs={nowMs}
      onOpen={setOpenId}
      onDone={done}
    />
  );
}

function VoteDialog({
  vote,
  nowMs,
  onOpen,
  onDone,
}: {
  vote: OpenVote;
  nowMs: number;
  onOpen: (pollId: number) => void;
  onDone: (pollId: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const readyAt = useRef(0);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [failed, setFailed] = useState(false);
  const { pollId } = vote;

  useEffect(() => {
    readyAt.current = Date.now() + VOTE_CLICK_GUARD_MS;
    const d = ref.current;
    if (d && !d.open) {
      try {
        d.showModal();
      } catch {
        d.setAttribute("open", ""); // fixed + z-[100] is the fallback
      }
    }
    onOpen(pollId);
    if (!announced.has(pollId)) {
      announced.add(pollId);
      playSound("notify");
      navigator.vibrate?.(200);
    }
  }, [pollId, onOpen]);

  // "Voto inviato ✓" for a second, then the next vote.
  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(() => onDone(pollId), SENT_MS);
    return () => clearTimeout(t);
  }, [sent, pollId, onDone]);

  const answer = (a: VoteAnswer) => async () => {
    if (busy || sent || Date.now() < readyAt.current) return;
    setBusy(true);
    setFailed(false);
    let res: Awaited<ReturnType<typeof castVote>>;
    try {
      res = await castVote(pollId, a);
    } catch {
      res = "unknown";
    }
    setBusy(false);
    if (res === "ok") setSent(true);
    else if (res === "unknown") setFailed(true);
    // closed, already, not_voter, invalid: nothing left to do on this vote.
    else onDone(pollId);
  };

  const disabled = busy || sent;
  return (
    <dialog
      ref={ref}
      // Escape does not dismiss: the guest answers or taps "Non ho visto".
      onCancel={(e) => e.preventDefault()}
      data-testid="vote-overlay"
      aria-live="assertive"
      className="fixed inset-0 z-[100] m-0 h-dvh max-h-none w-full max-w-none flex-col items-center justify-center gap-6 overflow-hidden border-0 bg-vv-bg bg-[radial-gradient(circle,rgb(168_85_247/0.3),transparent_65%)] p-6 text-center text-vv-text open:flex"
    >
      <div className="motion-safe:animate-[vv-fade-in_300ms_ease-out_both]">
        <p className="font-vv-mono text-[13px] tracking-widest text-vv-lilac">VOTAZIONE</p>
        <p className="mt-3 break-words font-display text-[32px] font-bold leading-tight">
          {vote.isDuel ? (
            "Chi ha vinto?"
          ) : (
            <>
              <strong>{vote.subject}</strong> ce l&apos;ha fatta?
            </>
          )}
        </p>
        <p className="mt-2 break-words text-lg text-vv-text2">{vote.title}</p>
        <p className="mt-3 font-vv-mono text-sm tabular-nums text-vv-text2" aria-label="Tempo rimasto">
          {formatClock(Date.parse(vote.closesAt) - nowMs)}
        </p>
      </div>
      {sent ? (
        <p role="status" className="font-display text-2xl font-bold text-vv-ok">
          Voto inviato ✓
        </p>
      ) : (
        <div className="flex w-full max-w-xs flex-col gap-3">
          {vote.isDuel ? (
            vote.options.map((o) => (
              <button
                key={o.assignmentId}
                type="button"
                disabled={disabled}
                onClick={answer({ pick: o.assignmentId })}
                className="vv-btn min-h-14 w-full break-words text-lg"
              >
                {o.name}
              </button>
            ))
          ) : (
            <div className="flex gap-3">
              <button
                type="button"
                disabled={disabled}
                onClick={answer("yes")}
                className="min-h-14 flex-1 rounded-xl border border-vv-ok bg-vv-ok/15 text-lg font-semibold text-vv-ok active:brightness-90 disabled:opacity-50"
              >
                Sì
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={answer("no")}
                className="min-h-14 flex-1 rounded-xl border border-vv-ko bg-vv-ko/15 text-lg font-semibold text-vv-ko active:brightness-90 disabled:opacity-50"
              >
                No
              </button>
            </div>
          )}
          {failed && (
            <p role="alert" className="text-sm text-vv-ko">
              Voto non inviato, riprova.
            </p>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={answer("skip")}
            className="mt-2 self-center text-sm text-vv-text2 underline underline-offset-4 disabled:opacity-50"
          >
            Non ho visto
          </button>
        </div>
      )}
    </dialog>
  );
}
