"use client";

import { useEffect, useState, useTransition } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import { canUsePasskeys } from "@/components/PasskeyLoginButton";
import {
  finishPasskeyRegistration,
  removeMyPasskeys,
  startPasskeyRegistration,
} from "@/lib/auth/passkey-actions";

const DISMISS_KEY = "passkey-offer-dismissed";

export function PasskeyOffer({
  hasPasskey,
  configured,
}: {
  hasPasskey: boolean;
  configured: boolean;
}) {
  const [supported, setSupported] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [has, setHas] = useState(hasPasskey);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    canUsePasskeys().then((ok) => {
      if (!alive) return;
      let wasDismissed = false;
      try {
        wasDismissed = localStorage.getItem(DISMISS_KEY) === "1";
      } catch {
        // ignore: treat as not dismissed
      }
      setDismissed(wasDismissed);
      setSupported(ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!configured || !supported) return null;

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore: the offer just reappears next time
    }
    setDismissed(true);
  }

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
    start(async () => {
      try {
        const res = await removeMyPasskeys();
        if (!res.ok) throw new Error("remove failed");
        setHas(false);
        setMessage(null);
      } catch {
        setMessage("Non è stato possibile disattivarlo, riprova.");
      }
    });
  }

  if (has) {
    return (
      <div className="flex flex-col gap-1">
        {message && (
          <p role="status" className="text-sm text-zinc-700">
            {message}
          </p>
        )}
        <button
          type="button"
          onClick={remove}
          disabled={pending}
          className="self-start text-xs text-zinc-600 underline disabled:opacity-50"
        >
          Disattiva Face ID
        </button>
      </div>
    );
  }

  if (dismissed && !message) return null;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-900">
      {message ? (
        <p role="status">{message}</p>
      ) : (
        <>
          <p>Vuoi entrare con Face ID o impronta la prossima volta?</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={activate}
              disabled={pending}
              className="rounded-xl bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-50"
            >
              Attiva
            </button>
            <button
              type="button"
              onClick={dismiss}
              disabled={pending}
              className="rounded-xl border border-zinc-300 px-4 py-2 disabled:opacity-50"
            >
              Non ora
            </button>
          </div>
        </>
      )}
    </div>
  );
}
