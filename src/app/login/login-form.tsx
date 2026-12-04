"use client";

import { useActionState, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AccessGranted } from "@/components/vv/AccessGranted";
import { safeFormAction, type FormState } from "@/lib/client/safe-action";
import { loginAction } from "./actions";

const initial: FormState = { error: null };
const safeLogin = safeFormAction(loginAction);

export function LoginForm() {
  const router = useRouter();
  const [state, action, pending] = useActionState(safeLogin, initial);
  // Next keeps this page alive (hidden) after navigating away. When it is hidden, mark the
  // current result as handled so coming back (e.g. after logging out) shows the form, not
  // the confirmation, and does not navigate again.
  const [handled, setHandled] = useState<FormState | null>(null);
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);
  useLayoutEffect(() => () => setHandled(latest.current), []);
  const destination = handled === state ? undefined : state.redirectTo;
  return (
    <>
      <form action={action} className="vv-card flex flex-col gap-4">
        <label className="flex flex-col gap-2">
          <span className="vv-label">Nome</span>
          <input
            name="name"
            defaultValue={state.values?.name}
            required
            maxLength={40}
            autoCorrect="off"
            autoComplete="username"
            className="vv-input"
          />
        </label>
        <label className="flex flex-col gap-2">
          <span className="vv-label">PIN</span>
          <input
            name="pin"
            type="password"
            inputMode="numeric"
            pattern="\d{4}|\d{8}"
            maxLength={8}
            required
            autoComplete="current-password"
            className="vv-input font-vv-mono tracking-[0.4em]"
          />
        </label>
        <p className="text-sm text-vv-text2">Nome e PIN te li dà l&apos;organizzatore</p>
        {state.error && (
          <p role="alert" className="text-sm text-vv-ko">
            {state.error}
          </p>
        )}
        <button type="submit" disabled={pending || !!destination} className="vv-btn w-full">
          {pending ? "Un attimo…" : "ENTRA NEL SISTEMA"}
        </button>
      </form>
      {destination && <AccessGranted onDone={() => router.replace(destination)} />}
    </>
  );
}
