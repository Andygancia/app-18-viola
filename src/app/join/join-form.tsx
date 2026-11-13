"use client";

import { useActionState } from "react";
import Link from "next/link";
import { safeFormAction } from "@/lib/client/safe-action";
import { registerAction, type FormState } from "./actions";

const initial: FormState = { error: null };
const safeRegister = safeFormAction(registerAction);

export function JoinForm({ code }: { code: string }) {
  const [state, action, pending] = useActionState(safeRegister, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="code" value={code} />
      <label className="flex flex-col gap-1 text-sm font-medium">
        Il tuo nome
        <input
          name="displayName"
          defaultValue={state.values?.displayName}
          required
          maxLength={40}
          autoComplete="name"
          className="rounded-lg border border-zinc-300 px-3 py-3 text-base"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Username
        <input
          name="username"
          defaultValue={state.values?.username}
          required
          minLength={3}
          maxLength={20}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="username"
          className="rounded-lg border border-zinc-300 px-3 py-3 text-base"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        PIN (6 cifre)
        <input
          name="pin"
          type="password"
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          required
          autoComplete="new-password"
          className="rounded-lg border border-zinc-300 px-3 py-3 text-base"
        />
      </label>
      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
          {state.showLogin && (
            <>
              {" "}
              <Link href="/login" className="font-medium underline">
                Accedi
              </Link>
            </>
          )}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-black px-4 py-3 text-base font-semibold text-white disabled:opacity-50"
      >
        {pending ? "Un attimo…" : "Entra alla festa"}
      </button>
    </form>
  );
}
