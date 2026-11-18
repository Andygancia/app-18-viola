"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useServerNow } from "@/lib/client/use-server-now";
import { activeMissions, formatClock, kindLabel, moreArriving, timerStage } from "@/lib/missions/active";
import type { MissionCard } from "@/lib/missions/load";
import { getMalusPending, subscribeMalusPending } from "@/lib/vv/malus-gate";
import { markSeen, readSeen, unseenActive } from "@/lib/vv/seen-alarms";
import { playSound, vibrateAlarm } from "@/lib/vv/sound";
import { IconGroup, IconTarget, IconUnlock } from "./icons";

const KIND_ICON = { individual: IconTarget, specific: IconUnlock, group: IconGroup, duel: IconTarget } as const;

/** Countdown digits follow the mini timer stages; the alarm itself is always fuchsia. */
const DIGITS: Record<ReturnType<typeof timerStage>, string> = {
  normal: "text-vv-text",
  warn: "text-vv-warn",
  danger: "text-vv-ko",
  final: "text-vv-ko",
  expired: "text-vv-ko",
};

/**
 * Full-screen alarm for missions this device has not announced yet: on load (missions that
 * arrived while the app was closed) and after PhaseListener refreshes on a new assignment.
 * Shows the most urgent one, with "+N altre missioni in arrivo" for the rest. A modal
 * <dialog>: focus stays inside and the page behind is inert. "VEDI MISSIONE" or Escape mark
 * every announced mission as seen.
 */
export function MissionAlarm({
  missions,
  serverNow,
  teamName,
}: {
  missions: MissionCard[];
  serverNow: string;
  teamName: string | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const nowMs = useServerNow(serverNow);
  // Ids announced by the open alarm; null while closed.
  const [ids, setIds] = useState<number[] | null>(null);

  // localStorage is read after mount only, so server and client markup match.
  useEffect(() => {
    const unseen = unseenActive(missions, readSeen(), Date.parse(serverNow));
    // Adopting the newly arrived missions (or closing when none is left) is syncing with
    // localStorage, an external store, so it has to happen in an effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIds(unseen.length ? unseen.map((m) => m.assignmentId) : null);
  }, [missions, serverNow]);

  // Announced missions still active now (one may run out while the alarm is open).
  const shown = ids ? activeMissions(missions, nowMs).filter((m) => ids.includes(m.assignmentId)) : [];
  const wanted = shown.length > 0;
  // A queued malus pop-up goes first: it only holds back the opening, never closes an open
  // alarm (closing would mark the missions as seen); a late malus stacks on top of it.
  const malusPending = useSyncExternalStore(subscribeMalusPending, getMalusPending, () => false);

  // Sound (by the shown mission's kind) and vibration once per opening, right at showModal():
  // refreshes that keep the alarm open re-run this effect without replaying them.
  const shownKind = shown[0]?.kind;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!wanted) {
      if (dialog.open) dialog.close();
      return;
    }
    if (!dialog.open) {
      // The live value too: a malus queued earlier in this same commit is not in this render yet.
      if (malusPending || getMalusPending()) return;
      dialog.showModal();
      playSound(shownKind === "group" ? "collective" : "alarm");
      vibrateAlarm();
    }
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, [wanted, malusPending, shownKind]);

  // "VEDI MISSIONE" and the dialog's close event (Escape) both end here; running twice is harmless.
  function dismiss() {
    if (ids) markSeen(ids);
    setIds(null);
  }

  const m = shown[0];
  const more = shown.length - 1;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={dismiss}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto border-0 bg-transparent p-0 text-vv-text backdrop:bg-vv-bg open:motion-safe:backdrop:animate-[vv-alarm-dark_600ms_ease-out_both]"
      data-testid="mission-alarm"
    >
      {m && (
        <AlarmBody
          mission={m}
          more={more}
          nowMs={nowMs}
          teamName={teamName}
          titleId={titleId}
          onSee={dismiss}
        />
      )}
    </dialog>
  );
}

function AlarmBody({
  mission: m,
  more,
  nowMs,
  teamName,
  titleId,
  onSee,
}: {
  mission: MissionCard;
  more: number;
  nowMs: number;
  teamName: string | null;
  titleId: string;
  onSee: () => void;
}) {
  const remaining = m.expiresAt ? Date.parse(m.expiresAt) - nowMs : null;
  const Icon = KIND_ICON[m.kind];
  // After the darkening and the glitch, the rest rises in; at rest everything is visible.
  const rise = "motion-safe:animate-[vv-alarm-rise_450ms_ease-out_1050ms_both]";

  return (
    <div className="flex min-h-full flex-col items-center bg-[radial-gradient(circle_at_50%_30%,rgb(240_77_187/0.25),transparent_60%)] px-[18px] pb-[calc(28px+env(safe-area-inset-bottom))] pt-[calc(28px+env(safe-area-inset-top))] text-center motion-safe:animate-[vv-alarm-dark_600ms_ease-out_both]">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center">
        <p className={`font-vv-mono text-[11px] tracking-[2px] text-vv-fuchsia ${rise}`}>
          VV18 // ALLARME ATTIVO
        </p>
        <h2
          id={titleId}
          className="mb-1.5 mt-[18px] font-display text-2xl font-bold tracking-[2px] text-vv-fuchsia [text-shadow:0_0_18px_rgb(240_77_187/0.8)] motion-safe:animate-[vv-alarm-glitch_450ms_steps(8,end)_600ms_both]"
        >
          {m.kind === "group" ? "ALLARME COLLETTIVO" : "ALLARME MISSIONE"}
        </h2>

        <div className={`w-full ${rise}`}>
          {remaining !== null && (
            <>
              <p
                role="timer"
                className={`mt-2.5 font-display text-[64px] font-bold leading-none tracking-[2px] tabular-nums ${DIGITS[timerStage(remaining)]}`}
              >
                {formatClock(remaining)}
              </p>
              <p className="mt-1.5 font-vv-mono text-[11px] tracking-[2px] text-vv-text2">TEMPO RIMANENTE</p>
            </>
          )}

          <div className="mt-[18px] w-full rounded-2xl border border-vv-fuchsia bg-vv-card p-3.5 text-left">
            <p className="flex items-center gap-1.5 font-vv-mono text-[10px] uppercase tracking-[1.5px] text-vv-fuchsia">
              <Icon size={14} />
              {kindLabel(m.kind, teamName)}
            </p>
            {m.duel?.opponent && (
              <p className="mt-1 font-vv-mono text-[10px] uppercase tracking-[1.5px] text-vv-fuchsia">
                CONTRO {m.duel.opponent}
              </p>
            )}
            <h3 className="mb-1 mt-1.5 font-display text-[19px] font-bold leading-snug text-vv-text">{m.title}</h3>
            {m.description && <p className="text-[13px] text-vv-text2">{m.description}</p>}
            <div className="mt-2.5 flex items-center justify-between gap-3 text-[13px]">
              <span className="font-display font-bold text-vv-fuchsia">+{m.points} PT</span>
              <span className="text-vv-text2">{m.requiresText ? "Prova: testo" : m.requiresPhoto ? "Prova: foto" : "Prova: nessuna foto"}</span>
            </div>
          </div>

          <Link
            href={`/missioni/${m.assignmentId}`}
            onClick={onSee}
            className="vv-btn mt-3.5 w-full bg-vv-fuchsia tracking-[1px] shadow-[0_0_18px_rgb(240_77_187/0.5)] hover:shadow-[0_0_24px_rgb(240_77_187/0.65)]"
          >
            VEDI MISSIONE
          </Link>
          {more > 0 && (
            <p className="mt-2.5 text-[13px] text-vv-text2">
              {moreArriving(more)}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
