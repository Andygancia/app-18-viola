"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { formatRemaining, remainingMs } from "@/lib/time/remaining";

export function Countdown({ expiresAt, serverNow }: { expiresAt: string; serverNow: string }) {
  const router = useRouter();
  const offset = useRef<number | null>(null);
  const refreshed = useRef(false);
  const [ms, setMs] = useState<number | null>(null);

  useEffect(() => {
    offset.current = Date.parse(serverNow) - Date.now();
    refreshed.current = false;
    const tick = () => {
      const left = remainingMs(expiresAt, Date.now(), offset.current ?? 0);
      setMs(left);
      if (left <= 0 && !refreshed.current) {
        refreshed.current = true;
        router.refresh();
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [expiresAt, serverNow, router]);

  if (ms === null) return <span aria-hidden>&nbsp;</span>;
  return (
    <span
      className={ms < 120_000 ? "font-semibold text-red-700" : "text-zinc-700"}
      data-testid="countdown"
    >
      {ms <= 0 ? "Scaduta" : `⏱ ${formatRemaining(ms)}`}
    </span>
  );
}
