"use client";

import { useActionState } from "react";
import type { FormState } from "../join/actions";
import { safeFormAction } from "@/lib/client/safe-action";
import { loginAction } from "./actions";

const initial: FormState = { error: null };
const safeLogin = safeFormAction(loginAction);

export function LoginForm() {
  const [state, action, pending] = useActionState(safeLogin, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Username
        <input
          name="username"
          defaultValue={state.values?.username}
          required
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="username"
          className="rounded-lg border border-zinc-300 px-3 py-3 text-base"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        PIN
        <input
          name="pin"
          type="password"
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          required
          autoComplete="current-password"
          className="rounded-lg border border-zinc-300 px-3 py-3 text-base"
        />
      </label>
      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-black px-4 py-3 text-base font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Un attimo…" : "Accedi"}
      </button>
    </form>
  );
}
