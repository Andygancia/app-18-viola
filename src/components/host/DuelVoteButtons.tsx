"use client";

import { useState, useTransition } from "react";
import { decideDuelVote } from "@/app/host/actions";

/** Tied duel vote: one button per contender ("Vince X" / "Vince Y"). */
export function DuelVoteButtons({
  pollId,
  options,
}: {
  pollId: number;
  options: { assignmentId: number; name: string }[];
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function decide(winner: number) {
    start(async () => {
      try {
        await decideDuelVote(pollId, winner);
        setError(null);
      } catch {
        setError("Operazione non riuscita");
      }
    });
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        {options.map((o) => (
          <button
            key={o.assignmentId}
            type="button"
            disabled={pending}
            onClick={() => decide(o.assignmentId)}
            className="min-h-11 flex-1 hv-btn-ok"
          >
            Vince {o.name}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-vv-ko">{error}</p>}
    </div>
  );
}
