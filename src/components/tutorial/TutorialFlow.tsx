"use client";

import { useCallback, useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { acceptRules } from "@/app/(guest)/home/actions";
import { completeTutorial, finishTutorial } from "@/app/tutorial/actions";
import { ProfileSetup } from "@/components/guest/ProfileSetup";
import { VvBodyTheme } from "@/components/vv/VvBodyTheme";
import {
  flowReducer,
  forwardBlocked,
  initialFlow,
  needsCompletion,
  writesAllowed,
  type FlowMode,
} from "@/lib/tutorial/flow";
import { setTutorialOpen } from "@/lib/tutorial/latch";
import { withTimeout } from "@/lib/tutorial/timeout";
import type { TutorialData } from "@/lib/tutorial/load";
import {
  clearSavedStep,
  DEFAULT_WELCOME,
  readSavedStep,
  resumeStep,
  saveStep,
  stepsFor,
  swipeAllowed,
  type StepId,
  type TutorialPath,
} from "@/lib/tutorial/steps";
import { AccessStep } from "./steps/AccessSteps";
import { DoneStep } from "./steps/DoneStep";
import { MalusStep } from "./steps/MalusStep";
import { NotifyStep, type TutorialDeviceProps } from "./steps/NotifyStep";
import { RulesStep } from "./steps/RulesStep";
import { TourStep } from "./TourStep";
import { WelcomeStep } from "./steps/WelcomeStep";

const OFFLINE = "Connessione assente. Riprova";
/** Horizontal distance (px) that turns a swipe into a step change, and how horizontal it must be. */
const SWIPE_MIN_DX = 60;
const SWIPE_RATIO = 1.5;

export type TutorialFlowProps = {
  path: TutorialPath;
  mode: FlowMode;
  data: TutorialData;
  /** Guest's current profile; null for the access path. */
  profile: { nickname: string | null; avatarUrl: string | null } | null;
  /** What the settings sheet passes to the Face ID row. */
  push: TutorialDeviceProps;
  exitHref: "/home" | "/accesso" | "/host/info";
};

/** The footer of a step: one main button (none when the step has its own) and an optional secondary. */
type Footer = {
  primary?: { label: string; onClick: () => void; disabled?: boolean };
  secondary?: { label: string; onClick: () => void };
};

/**
 * The first-access tutorial, full screen, in the style of a phone's setup: progress bar,
 * "Indietro", one step at a time, "Continua" at the bottom, horizontal swipe. On first run the
 * step is saved on the device, and arriving on the done step marks the tutorial completed.
 * In replay nothing is written and an X closes it at any time.
 */
export function TutorialFlow({ path, mode, data, profile, push, exitHref }: TutorialFlowProps) {
  const router = useRouter();
  const steps = stepsFor(path);
  const [state, dispatch] = useReducer(flowReducer, initialFlow(steps.length, mode));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const completing = useRef(false);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const step = steps[state.index];
  const isFirst = mode === "first";
  const writes = writesAllowed(mode, state.completion);
  const blocked = forwardBlocked(path, mode, step, state.completion);
  const isLast = state.index === steps.length - 1;
  const hasNickname = !!profile?.nickname?.trim();
  // A failed completion keeps its message (with "Riprova") for as long as it blocks the step.
  const completionFailed = blocked && state.completion === "error";
  const completionPending = blocked && state.completion === "pending";
  const message = error ?? (completionFailed ? OFFLINE : null);

  // First run: reopen where this device left off. Read after mount: the server has no storage.
  useEffect(() => {
    if (!isFirst) return;
    dispatch({ type: "resume", index: resumeStep(path, readSavedStep(), hasNickname) });
    // Only on mount: later nickname changes must not move the guest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isFirst && state.ready) saveStep(step);
  }, [isFirst, state.ready, step]);

  const complete = useCallback(async () => {
    if (completing.current) return;
    completing.current = true;
    dispatch({ type: "completion", status: "pending" });
    // Guests: the latch keeps the gate on this flow until "Inizia" (see latch.ts).
    if (path === "guest") setTutorialOpen(true);
    try {
      const res = await withTimeout(completeTutorial());
      dispatch({ type: "completion", status: res.ok ? "ok" : "error" });
    } catch (e) {
      unstable_rethrow(e);
      dispatch({ type: "completion", status: "error" });
    } finally {
      completing.current = false;
    }
  }, [path]);

  // Arriving on the done step (by Continua, swipe or resume) marks the tutorial completed.
  useEffect(() => {
    if (state.ready && needsCompletion(path, mode, step, state.completion)) void complete();
  }, [state.ready, path, mode, step, state.completion, complete]);

  function next() {
    if (blocked || isLast) return;
    setError(null);
    dispatch({ type: "next" });
  }

  function back() {
    setError(null);
    dispatch({ type: "back" });
  }

  /** Runs a network action; on failure shows the offline error and keeps the step. */
  async function attempt(fn: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      unstable_rethrow(e);
      setError(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  function leave() {
    router.replace(exitHref);
  }

  function finish() {
    if (!isFirst) return leave();
    if (blocked) return;
    void attempt(async () => {
      // Dropped first, so that the action's re-render already shows the app.
      setTutorialOpen(false);
      try {
        await withTimeout(finishTutorial());
      } catch (e) {
        setTutorialOpen(true);
        throw e;
      }
      clearSavedStep();
      router.replace(exitHref);
    });
  }

  function skip() {
    void attempt(async () => {
      const res = await withTimeout(completeTutorial());
      if (!res.ok) throw new Error("not completed");
      await withTimeout(finishTutorial());
      clearSavedStep();
      router.replace("/accesso");
    });
  }

  function acceptAndNext() {
    void attempt(async () => {
      const res = await withTimeout(acceptRules());
      if (!res.ok) throw new Error("rules not accepted");
      dispatch({ type: "next" });
    });
  }

  const { body, footer } = renderStep(step, {
    path,
    data,
    profile,
    push,
    writes,
    next,
    acceptAndNext,
  });

  const primary: Footer["primary"] = isLast
    ? { label: "Inizia", onClick: finish }
    : footer.primary;

  function onTouchStart(e: React.TouchEvent) {
    const target = e.target as Element;
    if (e.touches.length !== 1 || target.closest("input, textarea, select, [data-no-swipe]")) {
      touch.current = null;
      return;
    }
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }

  function onTouchEnd(e: React.TouchEvent) {
    const start = touch.current;
    touch.current = null;
    if (!start || !swipeAllowed(step) || busy) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < SWIPE_MIN_DX || Math.abs(dx) < Math.abs(dy) * SWIPE_RATIO) return;
    if (dx < 0) next();
    else if (state.index > 0) back();
  }

  const topRight =
    mode === "replay" ? (
      <button
        type="button"
        onClick={leave}
        aria-label="Chiudi il tutorial"
        className="-mr-2 flex min-h-11 min-w-11 items-center justify-center rounded-lg text-2xl leading-none text-vv-text2 hover:text-vv-text focus-visible:outline-2 focus-visible:outline-vv-lilac"
      >
        <span aria-hidden="true">×</span>
      </button>
    ) : path === "access" ? (
      <button
        type="button"
        onClick={skip}
        disabled={busy}
        className="-mr-2 min-h-11 rounded-lg px-2 text-sm text-vv-lilac focus-visible:outline-2 focus-visible:outline-vv-lilac disabled:opacity-50"
      >
        Salta
      </button>
    ) : null;

  return (
    <div className="vv-theme fixed inset-0 z-40 flex flex-col">
      <VvBodyTheme />
      <header className="mx-auto w-full max-w-sm px-4 pt-[calc(12px+env(safe-area-inset-top))]">
        <div
          role="progressbar"
          aria-label={`Passo ${state.index + 1} di ${steps.length}`}
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={state.index + 1}
          className="flex gap-1"
        >
          {steps.map((id, i) => (
            <span
              key={id}
              className={`h-1 flex-1 rounded-full transition-colors ${
                i <= state.index ? "bg-vv-violet shadow-[0_0_6px_rgb(168_85_247/0.6)]" : "bg-[#3a2a4f]"
              }`}
            />
          ))}
        </div>
        <div className="flex min-h-11 items-center justify-between gap-2 pt-1">
          {state.index > 0 ? (
            <button
              type="button"
              onClick={back}
              disabled={busy}
              className="-ml-2 min-h-11 rounded-lg px-2 text-sm text-vv-lilac focus-visible:outline-2 focus-visible:outline-vv-lilac disabled:opacity-50"
            >
              ‹ Indietro
            </button>
          ) : (
            <span />
          )}
          {topRight}
        </div>
      </header>

      <main
        // A new scroll box per step: each step starts from its top.
        key={state.ready ? step : "loading"}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {state.ready && (
          <div className="mx-auto flex min-h-full w-full max-w-sm flex-col px-4 py-4 motion-safe:animate-[vv-fade-in_220ms_ease-out]">
            {body}
          </div>
        )}
      </main>

      {state.ready && (primary || footer.secondary || message) && (
        <footer className="mx-auto flex w-full max-w-sm flex-col gap-2 px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-3">
          {message && (
            <div role="alert" className="flex items-center justify-between gap-3 text-sm text-vv-ko">
              <span>{message}</span>
              {completionFailed && (
                <button
                  type="button"
                  onClick={() => void complete()}
                  className="min-h-11 rounded-lg px-2 font-semibold text-vv-lilac focus-visible:outline-2 focus-visible:outline-vv-lilac"
                >
                  Riprova
                </button>
              )}
            </div>
          )}
          {primary && (
            <button
              type="button"
              onClick={primary.onClick}
              disabled={busy || blocked || primary.disabled}
              className="vv-btn w-full"
            >
              {busy || completionPending ? "Un attimo..." : primary.label}
            </button>
          )}
          {footer.secondary && (
            <button
              type="button"
              onClick={footer.secondary.onClick}
              disabled={busy || blocked}
              className="min-h-11 rounded-xl text-sm text-vv-text2 hover:text-vv-text focus-visible:outline-2 focus-visible:outline-vv-lilac disabled:opacity-50"
            >
              {footer.secondary.label}
            </button>
          )}
        </footer>
      )}
    </div>
  );
}

type StepContext = {
  path: TutorialPath;
  data: TutorialData;
  profile: TutorialFlowProps["profile"];
  push: TutorialDeviceProps;
  /** False in replay and once the tutorial is marked done: profile and rules are not saved. */
  writes: boolean;
  next: () => void;
  acceptAndNext: () => void;
};

/** The one switch over the steps: what each shows and which buttons its footer has. */
function renderStep(id: StepId, ctx: StepContext): { body: ReactNode; footer: Footer } {
  const proceed: Footer = { primary: { label: "Continua", onClick: ctx.next } };
  switch (id) {
    case "benvenuto":
      return {
        body: (
          <WelcomeStep
            title={ctx.path === "access" ? DEFAULT_WELCOME.accessTitle : ctx.data.welcome.title}
            body={ctx.data.welcome.body}
          />
        ),
        footer: proceed,
      };
    case "profilo":
      // ProfileSetup has its own "Continua" (save, then next).
      return {
        body: (
          <ProfileSetup
            mode={ctx.writes ? "tutorial" : "readonly"}
            initialNickname={ctx.profile?.nickname ?? null}
            avatarUrl={ctx.profile?.avatarUrl ?? null}
            onDone={ctx.next}
          />
        ),
        footer: {},
      };
    case "regole":
      return {
        body: <RulesStep sections={ctx.data.sections} />,
        footer: ctx.writes
          ? { primary: { label: "Ho letto le regole", onClick: ctx.acceptAndNext } }
          : proceed,
      };
    case "malus":
      return { body: <MalusStep types={ctx.data.malusTypes} />, footer: proceed };
    case "notifiche":
      return {
        body: <NotifyStep {...ctx.push} />,
        footer: { ...proceed, secondary: { label: "Più tardi", onClick: ctx.next } },
      };
    case "fine":
      // The flow turns the last step's button into "Inizia".
      return { body: <DoneStep path={ctx.path} />, footer: {} };
    case "tour-home":
    case "tour-allarme":
    case "tour-missioni":
    case "tour-malus":
    case "tour-classifica":
    case "tour-punti":
    case "tour-impostazioni":
    case "tour-swipe":
      return { body: <TourStep id={id} />, footer: proceed };
    case "acc-qr":
    case "acc-presenti":
    case "acc-navetta":
      return { body: <AccessStep id={id} />, footer: proceed };
  }
}
