"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { logoutAction } from "@/app/login/actions";
import { InstallGuide } from "@/components/guest/InstallGuide";
import { usePasskeyToggle, type PasskeyToggle } from "@/components/guest/PasskeyOffer";
import { ProfileSetup } from "@/components/guest/ProfileSetup";
import { usePushToggle, type PushToggle } from "@/components/guest/PushOptIn";
import { getAudioPref, setAudioPref, type AudioPref } from "@/lib/vv/audio";
import { isReducedMotion, setMotionPref } from "@/lib/vv/motion";
import { createClient } from "@/lib/supabase/browser";
import { IconBell, IconChevron, IconFace, IconMotion, IconPhoto, IconSound } from "./icons";

type Props = {
  open: boolean;
  onClose: () => void;
  nickname: string | null;
  displayName: string;
  avatarUrl: string | null;
  isHost: boolean;
  passkeyConfigured: boolean;
  hasPasskey: boolean;
};

/**
 * "IMPOSTAZIONI" bottom sheet. A modal <dialog>: the rest of the page is inert while it is
 * open (focus stays inside), Escape closes it, and so does a tap on the backdrop.
 * It stays mounted while closed so the push subscription is refreshed on every page load.
 */
export function SettingsSheet({ open, onClose, ...rest }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const push = usePushToggle();
  const passkey = usePasskeyToggle({ hasPasskey: rest.hasPasskey, configured: rest.passkeyConfigured });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    if (!open) return;
    // The page behind must not scroll under the sheet.
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      // A click on the dialog box itself (not its panel) is a click on the backdrop.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="inset-x-0 bottom-0 top-auto m-0 mx-auto w-full max-w-sm overflow-visible border-0 bg-transparent p-0 text-vv-text backdrop:bg-black/45 open:motion-safe:animate-[vv-sheet-up_220ms_ease-out]"
    >
      {open && <SheetBody titleId={titleId} onClose={onClose} push={push} passkey={passkey} {...rest} />}
    </dialog>
  );
}

function SheetBody({
  titleId,
  onClose,
  push,
  passkey,
  nickname,
  displayName,
  avatarUrl,
  isHost,
}: Omit<Props, "open" | "passkeyConfigured" | "hasPasskey"> & {
  titleId: string;
  push: PushToggle;
  passkey: PasskeyToggle;
}) {
  // Mounted only while open, on the client: reading localStorage here is safe.
  const [view, setView] = useState<"menu" | "profile" | "bonus">("menu");
  const [audio, setAudio] = useState<AudioPref>(getAudioPref);
  // What <html data-motion> says now: the saved choice, or the phone's setting.
  const [reduced, setReduced] = useState(isReducedMotion);
  const [showGuide, setShowGuide] = useState(false);
  const drag = useDragToClose(onClose);

  function toggleAudio() {
    const next = audio === "on" ? "off" : "on";
    setAudioPref(next);
    setAudio(next);
  }

  function toggleMotion() {
    const next = !reduced;
    setMotionPref(next ? "reduced" : "full");
    setReduced(next);
  }

  function togglePush() {
    if (push.state === "install") setShowGuide((v) => !v);
    else if (push.state === "on") void push.disable();
    else if (push.state === "off") void push.enable();
  }

  return (
    <div
      style={{
        transform: drag.y ? `translateY(${drag.y}px)` : undefined,
        transition: drag.active ? "none" : "transform 200ms ease-out",
      }}
      className="max-h-[85dvh] overflow-y-auto rounded-t-[22px] border-t border-vv-violet bg-vv-card px-4 pb-[calc(24px+env(safe-area-inset-bottom))] pt-3.5 shadow-[0_-10px_30px_rgb(168_85_247/0.25)]"
    >
      {/* Drag handle: pull it down to lower the sheet; past the threshold the sheet closes. */}
      <div
        aria-hidden="true"
        onPointerDown={drag.onPointerDown}
        onPointerMove={drag.onPointerMove}
        onPointerUp={drag.onPointerUp}
        onPointerCancel={drag.onPointerUp}
        className="-mx-4 -mt-3.5 flex cursor-grab touch-none select-none justify-center pb-3 pt-3.5 active:cursor-grabbing"
      >
        <div className="h-1 w-10 rounded-full bg-[#4a3a5f]" />
      </div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {view !== "menu" && (
            <button
              type="button"
              onClick={() => setView("menu")}
              className="-ml-2 min-h-11 rounded-lg px-2 text-sm text-vv-lilac focus-visible:outline-2 focus-visible:outline-vv-lilac"
            >
              ‹ Indietro
            </button>
          )}
          <h2 id={titleId} className={view === "profile" ? "sr-only" : "vv-label"}>
            {view === "bonus" ? "PUNTI BONUS" : "IMPOSTAZIONI"}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="-mr-2 min-h-11 rounded-lg px-2 text-sm text-vv-text2 hover:text-vv-text focus-visible:outline-2 focus-visible:outline-vv-lilac"
        >
          Chiudi
        </button>
      </div>

      {view === "profile" ? (
        <div className="pb-2 pt-2">
          <ProfileSetup mode="edit" initialNickname={nickname} avatarUrl={avatarUrl} />
        </div>
      ) : view === "bonus" ? (
        <BonusPointsView />
      ) : (
        <ul className="text-[15px]">
          <li>
            <LinkRow onClick={() => setView("profile")} icon={<Glyph>✎</Glyph>} label="Soprannome">
              <span className="max-w-[45vw] truncate">{nickname ?? displayName}</span>
            </LinkRow>
          </li>
          <li>
            <LinkRow onClick={() => setView("profile")} icon={<IconPhoto size={18} />} label="Foto profilo">
              Cambia
            </LinkRow>
          </li>
          <li>
            <LinkRow onClick={() => setView("bonus")} icon={<Glyph>★</Glyph>} label="Punti bonus">
              Leggi
            </LinkRow>
          </li>

          {push.state !== "unavailable" && (
            <li className="border-b border-[#2c1f3d]">
              <ToggleRow
                icon={<IconBell size={18} />}
                label="Notifiche"
                on={push.state === "on"}
                disabled={push.busy || push.state === "checking" || push.state === "denied"}
                onToggle={togglePush}
              />
              {push.state === "denied" && (
                <Note>Hai bloccato le notifiche. Puoi riattivarle dalle impostazioni del browser.</Note>
              )}
              {push.error && (
                <Note alert>Non è stato possibile cambiare le notifiche, riprova.</Note>
              )}
              {push.state === "install" && showGuide && (
                <div className="pb-3">
                  <InstallGuide onClose={() => setShowGuide(false)} />
                </div>
              )}
            </li>
          )}

          {passkey.available && (
            <li className="border-b border-[#2c1f3d]">
              <ToggleRow
                icon={<IconFace size={18} />}
                label="Face ID"
                on={passkey.has}
                disabled={passkey.pending}
                onToggle={passkey.has ? passkey.remove : passkey.activate}
              />
              {passkey.message && <Note>{passkey.message}</Note>}
            </li>
          )}

          <li className="border-b border-[#2c1f3d]">
            <ToggleRow icon={<IconSound size={18} />} label="Audio" on={audio === "on"} onToggle={toggleAudio} />
          </li>

          <li className="border-b border-[#2c1f3d]">
            <ToggleRow
              icon={<IconMotion size={18} />}
              label="Animazioni ridotte"
              on={reduced}
              onToggle={toggleMotion}
            />
          </li>

          {isHost && (
            <li className="border-b border-[#2c1f3d]">
              <Link
                href="/host"
                // Close first: Next keeps this route alive while hidden, and it must not reopen on return.
                onClick={onClose}
                className="flex min-h-12 items-center justify-between gap-3 px-1 py-2 focus-visible:outline-2 focus-visible:outline-vv-lilac"
              >
                <span className="flex items-center gap-2.5">
                  <Glyph>⌂</Glyph>
                  Area host
                </span>
                <IconChevron size={16} className="text-vv-text2" />
              </Link>
            </li>
          )}

          <li>
            <form action={logoutAction} onSubmit={onClose}>
              <button
                type="submit"
                className="flex min-h-12 w-full items-center gap-2.5 px-1 py-2 text-left text-vv-ko focus-visible:outline-2 focus-visible:outline-vv-lilac"
              >
                <Glyph className="text-vv-ko">⎋</Glyph>
                Esci
              </button>
            </form>
          </li>
        </ul>
      )}
    </div>
  );
}

/** Distance (px) or downward speed (px/ms) past which letting go of the handle closes the sheet. */
const CLOSE_DISTANCE = 110;
const CLOSE_SPEED = 0.6;

/**
 * Drag-down-to-close for the sheet's handle: the panel follows the finger downwards; on release
 * it slides out and closes if pulled far or fast enough, otherwise it springs back.
 */
function useDragToClose(onClose: () => void) {
  const start = useRef<{ y: number; lastY: number; lastT: number; speed: number } | null>(null);
  const [y, setY] = useState(0);
  const [active, setActive] = useState(false);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { y: e.clientY, lastY: e.clientY, lastT: e.timeStamp, speed: 0 };
    setActive(true);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const s = start.current;
    if (!s) return;
    const dt = e.timeStamp - s.lastT;
    if (dt > 0) s.speed = (e.clientY - s.lastY) / dt;
    s.lastY = e.clientY;
    s.lastT = e.timeStamp;
    setY(Math.max(0, e.clientY - s.y));
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const s = start.current;
    start.current = null;
    setActive(false);
    if (!s) return;
    const dy = Math.max(0, e.clientY - s.y);
    if (dy > CLOSE_DISTANCE || (dy > 20 && s.speed > CLOSE_SPEED)) {
      setY(window.innerHeight);
      window.setTimeout(onClose, 200);
    } else {
      setY(0);
    }
  }

  return { y, active, onPointerDown, onPointerMove, onPointerUp };
}

/** The host's "Punti bonus" text (Host → Info e regole), read when the view opens. */
function BonusPointsView() {
  const [state, setState] = useState<{ status: "loading" } | { status: "error" } | { status: "ready"; text: string }>({
    status: "loading",
  });

  useEffect(() => {
    let alive = true;
    createClient()
      .from("event_settings")
      .select("bonus_points_text")
      .eq("id", 1)
      .maybeSingle()
      .then(
        ({ data, error }) => {
          if (!alive) return;
          if (error) setState({ status: "error" });
          else setState({ status: "ready", text: (data?.bonus_points_text as string | undefined)?.trim() ?? "" });
        },
        () => alive && setState({ status: "error" }),
      );
    return () => {
      alive = false;
    };
  }, []);

  if (state.status === "loading") return <p className="py-4 text-sm text-vv-text2">Caricamento...</p>;
  if (state.status === "error")
    return (
      <p role="alert" className="py-4 text-sm text-vv-ko">
        Non è stato possibile caricare il testo.
      </p>
    );
  if (!state.text) return <p className="py-4 text-[15px] text-vv-text2">Nessuna informazione per ora.</p>;
  return <p className="whitespace-pre-line break-words py-3 text-[15px] leading-relaxed">{state.text}</p>;
}

function Glyph({ children, className = "text-vv-lilac" }: { children: ReactNode; className?: string }) {
  return (
    <span aria-hidden="true" className={`w-[18px] text-center text-[15px] leading-none ${className}`}>
      {children}
    </span>
  );
}

function LinkRow({
  icon,
  label,
  children,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center justify-between gap-3 border-b border-[#2c1f3d] px-1 py-2 text-left focus-visible:outline-2 focus-visible:outline-vv-lilac"
    >
      <span className="flex items-center gap-2.5">
        <span className="flex text-vv-lilac">{icon}</span>
        {label}
      </span>
      <span className="flex min-w-0 items-center gap-1 text-[13px] text-vv-text2">
        {children}
        <span aria-hidden="true">›</span>
      </span>
    </button>
  );
}

export function ToggleRow({
  icon,
  label,
  on,
  disabled = false,
  onToggle,
}: {
  icon: ReactNode;
  label: string;
  on: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onToggle}
      className="flex min-h-12 w-full items-center justify-between gap-3 px-1 py-2 text-left focus-visible:outline-2 focus-visible:outline-vv-lilac disabled:cursor-default"
    >
      <span className="flex items-center gap-2.5">
        <span className="flex text-vv-lilac">{icon}</span>
        {label}
      </span>
      <span
        aria-hidden="true"
        className={`relative h-5 w-[34px] shrink-0 rounded-full transition-colors ${
          on ? "bg-vv-violet shadow-[0_0_10px_rgb(168_85_247/0.5)]" : "bg-[#3a2a4f]"
        } ${disabled ? "opacity-50" : ""}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left] duration-150 ${
            on ? "left-4" : "left-0.5"
          }`}
        />
      </span>
    </button>
  );
}

export function Note({ children, alert = false }: { children: ReactNode; alert?: boolean }) {
  return (
    <p role={alert ? "alert" : "status"} className={`px-1 pb-3 text-sm ${alert ? "text-vv-ko" : "text-vv-text2"}`}>
      {children}
    </p>
  );
}
