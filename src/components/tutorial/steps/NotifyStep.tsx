"use client";

import { usePasskeyToggle } from "@/components/guest/PasskeyOffer";
import { usePushToggle } from "@/components/guest/PushOptIn";
import { DeviceRows } from "@/components/vv/SettingsRows";

export type TutorialDeviceProps = { passkeyConfigured: boolean; hasPasskey: boolean };

/**
 * "Resta collegato": the settings sheet's notification and Face ID rows. Optional. On iPhone
 * outside the home screen the install steps show at once.
 */
export function NotifyStep({ passkeyConfigured, hasPasskey }: TutorialDeviceProps) {
  const push = usePushToggle();
  const passkey = usePasskeyToggle({ hasPasskey, configured: passkeyConfigured });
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
        <ul className="vv-card py-1 text-[15px] [&>li:last-child]:border-b-0">
          <DeviceRows push={push} passkey={passkey} guideOpenByDefault />
        </ul>
      )}
    </div>
  );
}
