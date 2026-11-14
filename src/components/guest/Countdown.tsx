"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconClock } from "@/components/vv/icons";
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
      className={`inline-flex items-center gap-1.5 font-vv-mono tabular-nums tracking-[1px] ${
        ms < 120_000 ? "font-semibold text-vv-ko" : "text-vv-warn"
      }`}
      data-testid="countdown"
    >
      {ms > 0 && <IconClock size={15} />}
      {ms <= 0 ? "Scaduta" : formatRemaining(ms)}
    </span>
  );
}
