export type LoadSample = {
  t: number;
  ok: boolean;
  serverMs: number | null;
  dbClients: number | null;
  dbMax: number | null;
  dbActive: number | null;
  qps: number | null;
  xact: number | null;
};

export type LoadStatus =
  | "Normale"
  | "Sotto sforzo"
  | "Lento"
  | "Al limite"
  | "Nessuna risposta";

export const MAX_SAMPLES = 60;

export function serverStatus(ms: number | null): LoadStatus {
  if (ms === null) return "Nessuna risposta";
  if (ms < 800) return "Normale";
  if (ms < 2000) return "Sotto sforzo";
  return "Lento";
}

export function dbStatus(
  clients: number | null,
  max: number | null,
): LoadStatus {
  if (clients === null || max === null || max <= 0) return "Nessuna risposta";
  const ratio = clients / max;
  if (ratio < 0.5) return "Normale";
  if (ratio < 0.8) return "Sotto sforzo";
  return "Al limite";
}

export function nextSamples(
  prev: LoadSample[],
  s: Omit<LoadSample, "qps">,
): LoadSample[] {
  let qps: number | null = null;
  if (s.ok && s.xact !== null) {
    let last: LoadSample | undefined;
    for (let i = prev.length - 1; i >= 0; i--) {
      if (prev[i].ok && prev[i].xact !== null) {
        last = prev[i];
        break;
      }
    }
    if (last && last.xact !== null) {
      const dt = (s.t - last.t) / 1000;
      const delta = s.xact - last.xact;
      if (dt > 0 && delta >= 0) qps = delta / dt;
    }
  }
  return [...prev, { ...s, qps }].slice(-MAX_SAMPLES);
}
