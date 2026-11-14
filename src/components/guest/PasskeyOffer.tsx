"use client";

import { useEffect, useState, useTransition } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import { canUsePasskeys } from "@/components/PasskeyLoginButton";
import {
  finishPasskeyRegistration,
  removeMyPasskeys,
  startPasskeyRegistration,
} from "@/lib/auth/passkey-actions";

export type PasskeyToggle = {
  /** False until the device is known to support passkeys, and when the server is not set up. */
  available: boolean;
  has: boolean;
  pending: boolean;
  message: string | null;
  activate: () => void;
  remove: () => void;
};

/** Face ID / fingerprint state and actions for the settings sheet. */
export function usePasskeyToggle({
  hasPasskey,
  configured,
}: {
  hasPasskey: boolean;
  configured: boolean;
}): PasskeyToggle {
  const [supported, setSupported] = useState(false);
  const [has, setHas] = useState(hasPasskey);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!configured) return;
    let alive = true;
    canUsePasskeys().then((ok) => {
      if (alive) setSupported(ok);
    });
    return () => {
      alive = false;
    };
  }, [configured]);

  function activate() {
    setMessage(null);
    start(async () => {
      try {
        const options = await startPasskeyRegistration();
        const response = await startRegistration({ optionsJSON: options });
        const res = await finishPasskeyRegistration(response);
        if (res.ok) {
          setHas(true);
          setMessage("Fatto! Al prossimo accesso basta un tocco.");
        } else {
          setMessage("Non è stato possibile attivarlo, puoi continuare a usare il PIN.");
        }
      } catch {
        setMessage("Non è stato possibile attivarlo, puoi continuare a usare il PIN.");
      }
    });
  }

  function remove() {
    setMessage(null);
    start(async () => {
      try {
        const res = await removeMyPasskeys();
        if (!res.ok) throw new Error("remove failed");
        setHas(false);
      } catch {
        setMessage("Non è stato possibile disattivarlo, riprova.");
      }
    });
  }

  return { available: configured && supported, has, pending, message, activate, remove };
}
