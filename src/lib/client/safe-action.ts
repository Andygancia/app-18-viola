"use client";

import { unstable_rethrow } from "next/navigation";
import { useState, useTransition } from "react";
import type { PostLoginPath } from "@/lib/auth/destination";

export type FormState = {
  error: string | null;
  // Re-fills the (non-secret) fields: React resets uncontrolled forms after an action.
  values?: { name?: string };
  // Set by a successful login: the client shows a confirmation, then navigates here.
  redirectTo?: PostLoginPath;
};

export const NETWORK_ERROR = "Connessione assente o errore, riprova";

/**
 * Wraps a server action used with useActionState: a network blip becomes an
 * error state instead of an uncaught exception (redirects are re-thrown).
 */
export function safeFormAction(
  action: (prev: FormState, formData: FormData) => Promise<FormState>,
): (prev: FormState, formData: FormData) => Promise<FormState> {
  return async (prev, formData) => {
    try {
      return await action(prev, formData);
    } catch (e) {
      unstable_rethrow(e);
      return {
        error: NETWORK_ERROR,
        values: { name: String(formData.get("name") ?? "") },
      };
    }
  };
}

/** useTransition + try/catch: runs a server action and exposes an inline error. */
export function useSafeTransition() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(fn: () => Promise<unknown>) {
    setError(null);
    start(async () => {
      try {
        await fn();
      } catch (e) {
        unstable_rethrow(e);
        setError(NETWORK_ERROR);
      }
    });
  }
  return { pending, error, run };
}
