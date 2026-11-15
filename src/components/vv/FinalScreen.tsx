import Link from "next/link";
import type { CSSProperties } from "react";

/** One short burst: angle (deg), distance (px), delay (ms), size (px). Fixed so server and client markup match. */
const PARTICLES: { angle: number; dist: number; delay: number; size: number }[] = [
  { angle: 0, dist: 150, delay: 0, size: 6 },
  { angle: 30, dist: 120, delay: 120, size: 4 },
  { angle: 60, dist: 170, delay: 60, size: 5 },
  { angle: 90, dist: 140, delay: 200, size: 4 },
  { angle: 120, dist: 180, delay: 30, size: 6 },
  { angle: 150, dist: 125, delay: 160, size: 4 },
  { angle: 180, dist: 160, delay: 90, size: 5 },
  { angle: 210, dist: 135, delay: 240, size: 4 },
  { angle: 240, dist: 175, delay: 10, size: 6 },
  { angle: 270, dist: 130, delay: 140, size: 4 },
  { angle: 300, dist: 165, delay: 70, size: 5 },
  { angle: 330, dist: 120, delay: 220, size: 4 },
];

function particleStyle(p: (typeof PARTICLES)[number]): CSSProperties {
  const rad = (p.angle * Math.PI) / 180;
  return {
    width: p.size,
    height: p.size,
    animationDelay: `${p.delay}ms`,
    "--dx": `${Math.round(Math.cos(rad) * p.dist)}px`,
    "--dy": `${Math.round(Math.sin(rad) * p.dist)}px`,
  } as CSSProperties;
}

/** Home once the evening is over: closing message, the guest's totals and the way to the leaderboard. */
export function FinalScreen({
  points,
  completed,
  leaderboardVisible,
}: {
  points: number;
  completed: number;
  leaderboardVisible: boolean;
}) {
  return (
    <section className="relative flex flex-col items-center gap-3 pt-6 text-center">
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-24 hidden motion-safe:block">
        {PARTICLES.map((p, i) => (
          <span
            key={i}
            className="absolute -translate-1/2 rounded-full bg-vv-violet opacity-0 shadow-[0_0_10px_rgb(168_85_247/0.8)] motion-safe:animate-[vv-particle_1800ms_ease-out_both]"
            style={particleStyle(p)}
          />
        ))}
      </div>
      <p className="vv-label text-vv-violet">VV18 // MISSIONI TERMINATE</p>
      <p className="text-[13px] text-vv-text2">
        Il sistema è stato disattivato.
        <br />
        Grazie per aver giocato.
      </p>
      <dl className="mt-2 grid w-full grid-cols-2 gap-2">
        <div className="flex flex-col-reverse rounded-xl border border-[#2c1f3d] bg-vv-card px-2 py-2.5">
          <dt className="font-vv-mono text-[10px] tracking-[0.5px] text-vv-text2">PUNTI</dt>
          <dd className="font-display text-2xl font-bold text-vv-lilac">{points}</dd>
        </div>
        <div className="flex flex-col-reverse rounded-xl border border-[#2c1f3d] bg-vv-card px-2 py-2.5">
          <dt className="font-vv-mono text-[10px] tracking-[0.5px] text-vv-text2">COMPLETATE</dt>
          <dd className="font-display text-2xl font-bold text-vv-ok">{completed}</dd>
        </div>
      </dl>
      {leaderboardVisible ? (
        <Link href="/leaderboard" className="vv-btn mt-2 w-full">
          VEDI LA CLASSIFICA
        </Link>
      ) : (
        <p className="mt-2 text-sm text-vv-text2">La classifica verrà svelata a breve.</p>
      )}
      <Link
        href="/missioni?f=archivio"
        className="flex min-h-12 w-full items-center justify-center rounded-xl border border-vv-violet font-vv-sans text-[15px] font-semibold tracking-[0.5px] text-vv-lilac hover:text-vv-text"
      >
        ARCHIVIO MISSIONI
      </Link>
    </section>
  );
}
