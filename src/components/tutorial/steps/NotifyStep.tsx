"use client";

import { useState } from "react";
import { InstallGuide } from "@/components/guest/InstallGuide";
import { usePasskeyToggle } from "@/components/guest/PasskeyOffer";
import { usePushToggle } from "@/components/guest/PushOptIn";
import { Note, ToggleRow } from "@/components/vv/SettingsSheet";
import { IconBell, IconFace } from "@/components/vv/icons";

export type TutorialDeviceProps = { passkeyConfigured: boolean; hasPasskey: boolean };

/** "Resta collegato": the same notification and Face ID rows as the settings sheet. Optional. */
export function NotifyStep({ passkeyConfigured, hasPasskey }: TutorialDeviceProps) {
  const push = usePushToggle();
  const passkey = usePasskeyToggle({ hasPasskey, configured: passkeyConfigured });
  // On iPhone outside the home screen the install steps show at once; "Ho capito" hides them.
  const [guideHidden, setGuideHidden] = useState(false);

  function togglePush() {
    if (push.state === "install") setGuideHidden((v) => !v);
    else if (push.state === "on") void push.disable();
    else if (push.state === "off") void push.enable();
  }

  const nothingToSet = push.state === "unavailable" && !passkey.available;

  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-2xl font-bold text-vv-text">Resta collegato</h1>
      <p className="text-[15px] leading-relaxed text-vv-text2">
        {nothingToSet
          ? "Tieni l'app aperta: le missioni arrivano qui. Notifiche e Face ID li trovi poi in Impostazioni."
          : "Attiva le notifiche per non perdere le missioni, e Face ID per rientrare con un tocco."}
      </p>

      {!nothingToSet && (
        <ul className="vv-card py-1 text-[15px]">
          {push.state !== "unavailable" && (
            <li className="border-b border-[#2c1f3d] last:border-b-0">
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
              {push.state === "install" && !guideHidden && (
                <div className="pb-3">
                  <InstallGuide onClose={() => setGuideHidden(true)} />
                </div>
              )}
            </li>
          )}

          {passkey.available && (
            <li className="border-b border-[#2c1f3d] last:border-b-0">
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
        </ul>
      )}
    </div>
  );
}
