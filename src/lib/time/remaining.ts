export function remainingMs(expiresAt: string, nowMs: number, serverOffsetMs: number): number {
  return Math.max(0, Date.parse(expiresAt) - (nowMs + serverOffsetMs));
}

export function formatRemaining(ms: number): string {
  if (ms <= 0) return "Scaduta";
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  if (h >= 1) return `${h}:${String(m).padStart(2, "0")}:${ss}`;
  return `${m}:${ss}`;
}
