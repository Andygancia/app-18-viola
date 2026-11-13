"use client";

import { useActionState } from "react";
import { safeFormAction, type FormState } from "@/lib/client/safe-action";
import { loginAction } from "./actions";

const initial: FormState = { error: null };
const safeLogin = safeFormAction(loginAction);

export function LoginForm() {
  const [state, action, pending] = useActionState(safeLogin, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Nome
        <input
          name="name"
          defaultValue={state.values?.name}
          required
          maxLength={40}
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
          pattern="\d{4}"
          maxLength={4}
          required
          autoComplete="current-password"
          className="rounded-lg border border-zinc-300 px-3 py-3 text-base"
        />
      </label>
      <p className="text-sm text-zinc-700">Nome e PIN te li dà l&apos;organizzatore</p>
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
