"use client";

import { useState, type ReactNode } from "react";
import { InstallGuide } from "@/components/guest/InstallGuide";
import type { PasskeyToggle } from "@/components/guest/PasskeyOffer";
import type { PushToggle } from "@/components/guest/PushOptIn";
import { IconBell, IconFace } from "./icons";

/**
 * The "Notifiche" and "Face ID" rows (as <li>s), shared by the settings sheet and the tutorial.
 * The caller owns the hooks: the sheet keeps them mounted so the push subscription is refreshed.
 */
export function DeviceRows({
  push,
  passkey,
  guideOpenByDefault = false,
}: {
  push: PushToggle;
  passkey: PasskeyToggle;
  /** Show the iPhone install steps at once instead of on the first tap of the toggle. */
  guideOpenByDefault?: boolean;
}) {
  const [showGuide, setShowGuide] = useState(guideOpenByDefault);

  function togglePush() {
    if (push.state === "install") setShowGuide((v) => !v);
    else if (push.state === "on") void push.disable();
    else if (push.state === "off") void push.enable();
  }

  return (
    <>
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
          {push.error && <Note alert>Non è stato possibile cambiare le notifiche, riprova.</Note>}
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
    </>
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
