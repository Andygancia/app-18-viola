const TZ = "Europe/Rome";

const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

function romeParts(ms: number): { y: string; mo: string; d: string; h: string; mi: string } {
  const p: Record<string, string> = {};
  for (const part of fmt.formatToParts(new Date(ms))) p[part.type] = part.value;
  return { y: p.year, mo: p.month, d: p.day, h: p.hour, mi: p.minute };
}

/** Offset (ms) of Europe/Rome from UTC at the given instant. */
function romeOffsetMs(ms: number): number {
  const p = romeParts(ms);
  const asUtc = Date.UTC(+p.y, +p.mo - 1, +p.d, +p.h, +p.mi);
  return asUtc - Math.floor(ms / 60000) * 60000;
}

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** "YYYY-MM-DDTHH:mm" interpreted in Europe/Rome -> UTC ISO string, or null if invalid. */
export function romeLocalToUtcIso(local: string): string | null {
  if (typeof local !== "string") return null;
  const m = LOCAL_RE.exec(local);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const naive = Date.UTC(y, mo - 1, d, h, mi);
  const check = new Date(naive);
  if (
    check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d ||
    check.getUTCHours() !== h || check.getUTCMinutes() !== mi
  ) return null;
  // Guess with the offset at the naive instant, then re-evaluate once to settle DST.
  let utc = naive - romeOffsetMs(naive);
  utc = naive - romeOffsetMs(utc);
  return new Date(utc).toISOString();
}

/** UTC ISO string -> "YYYY-MM-DDTHH:mm" in Europe/Rome. */
export function utcIsoToRomeLocal(iso: string): string {
  const p = romeParts(new Date(iso).getTime());
  return `${p.y}-${p.mo}-${p.d}T${p.h}:${p.mi}`;
}

/** UTC ISO string -> Rome "HH:MM" and "DD/MM". */
export function formatRomeHmDm(iso: string): { hm: string; dm: string } {
  const p = romeParts(new Date(iso).getTime());
  return { hm: `${p.h}:${p.mi}`, dm: `${p.d}/${p.mo}` };
}
