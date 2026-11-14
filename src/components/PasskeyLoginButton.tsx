"use client";

import { unstable_rethrow } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import { IconFace } from "@/components/vv/icons";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { finishPasskeyLogin, startPasskeyLogin } from "@/lib/auth/passkey-actions";

export async function canUsePasskeys(): Promise<boolean> {
  try {
    return (
      !!window.PublicKeyCredential &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    );
  } catch {
    return false;
  }
}

const GENERIC_ERROR = "Accesso non riuscito, riprova o usa il PIN";

export function PasskeyLoginButton({ configured }: { configured: boolean }) {
  const [supported, setSupported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    canUsePasskeys().then((ok) => {
      if (alive) setSupported(ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!configured || !supported) return null;

  function onClick() {
    setError(null);
    start(async () => {
      try {
        const started = await startPasskeyLogin();
        if (!started.ok) {
          setError(GENERIC_ERROR);
          return;
        }
        const response = await startAuthentication({ optionsJSON: started.options });
        // On success the action redirects to /home and never returns.
        const res = await finishPasskeyLogin(response);
        if (!res.ok) {
          setError(
            res.error === "unknown_passkey"
              ? "Questa passkey non è più valida, entra con nome e PIN"
              : res.error === "rate_limited"
                ? AUTH_MESSAGES.rate_limited
                : res.error === "disabled"
                  ? AUTH_MESSAGES.disabled
                  : GENERIC_ERROR,
          );
        }
      } catch (e) {
        // Rethrow only Next control flow (redirects); anything else keeps the PIN form usable.
        unstable_rethrow(e);
        setError(GENERIC_ERROR);
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-vv-violet/60 bg-vv-card px-4 py-3 text-[15px] font-semibold text-vv-text transition-colors hover:border-vv-violet focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vv-lilac disabled:opacity-50"
      >
        <IconFace className="text-vv-lilac" />
        {pending ? "Un attimo…" : "Accedi con Face ID / impronta"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-vv-ko">
          {error}
        </p>
      )}
    </div>
  );
}
