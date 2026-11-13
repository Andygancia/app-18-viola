"use client";

import { useState, useTransition } from "react";
import { reviewSubmission } from "@/app/host/actions";

export function ReviewButtons({
  id,
  current,
}: {
  id: string;
  current: "pending" | "approved" | "rejected";
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function decide(decision: "approved" | "rejected") {
    start(async () => {
      try {
        await reviewSubmission(id, decision);
        setError(null);
      } catch {
        setError("Operazione non riuscita");
      }
    });
  }

  const base = "min-h-11 flex-1 rounded-xl px-4 py-2 font-medium disabled:opacity-50";
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        {current !== "approved" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => decide("approved")}
            className={`${base} bg-green-700 text-white`}
          >
            Approva
          </button>
        )}
        {current !== "rejected" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => decide("rejected")}
            className={`${base} bg-red-700 text-white`}
          >
            Rifiuta
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
