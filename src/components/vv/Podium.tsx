"use client";

import { useEffect, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { publicName, type LeaderboardRow } from "@/lib/leaderboard";
import { podiumSlots } from "@/lib/vv/podium";

type Size = "normal" | "large";
type Place = 1 | 2 | 3;

/** Entrance order 3rd, 2nd, 1st, about 0.4 s apart. */
const DELAY_MS: Record<Place, number> = { 3: 0, 2: 400, 1: 800 };
const RISE_MS = 500;
/** After the sequence the animation classes go, so a hidden-then-shown route never replays it. */
const SEQUENCE_MS = DELAY_MS[1] + RISE_MS + 200;

const LOOK: Record<
  Size,
  {
    gap: string;
    bar: Record<Place, string>;
    avatar: Record<Place, "md" | "xl" | "lg" | "2xl">;
    name: Record<Place, string>;
    place: Record<Place, string>;
    points: string;
    row: string;
    rowAvatar: "sm" | "xl";
  }
> = {
  normal: {
    gap: "gap-1.5",
    bar: { 1: "h-[100px]", 2: "h-[70px]", 3: "h-[52px]" },
    avatar: { 1: "xl", 2: "md", 3: "md" },
    name: { 1: "text-[13px] font-semibold", 2: "text-xs", 3: "text-xs" },
    place: { 1: "text-2xl", 2: "text-lg", 3: "text-base" },
    points: "text-xs",
    row: "gap-2 rounded-xl px-2.5 py-2 text-[13px]",
    rowAvatar: "sm",
  },
  large: {
    gap: "gap-6",
    bar: { 1: "h-[300px]", 2: "h-[210px]", 3: "h-[160px]" },
    avatar: { 1: "2xl", 2: "lg", 3: "lg" },
    name: { 1: "text-4xl font-semibold", 2: "text-3xl", 3: "text-3xl" },
    place: { 1: "text-7xl", 2: "text-6xl", 3: "text-5xl" },
    points: "text-3xl",
    row: "gap-5 rounded-2xl px-6 py-4 text-3xl",
    rowAvatar: "xl",
  },
};

const BAR_BORDER: Record<Place, string> = {
  1: "border-vv-violet shadow-[0_0_18px_rgb(168_85_247/0.4)]",
  2: "border-vv-lilac",
  3: "border-[#6b4f8a]",
};

/** Visual order: 2nd left, 1st centre, 3rd right (the DOM keeps rank order for screen readers). */
const ORDER: Record<Place, string> = { 1: "order-2", 2: "order-1", 3: "order-3" };

/**
 * VV18 podium plus the list from position 4. `animate` plays the 3rd → 2nd → 1st entrance on
 * the first mount only (motion-safe): later prop changes (AutoRefresh) never replay it.
 */
export function Podium({
  rows,
  currentUserId,
  size = "normal",
  animate = false,
}: {
  rows: LeaderboardRow[];
  currentUserId?: string;
  size?: Size;
  animate?: boolean;
}) {
  // Fixed at mount: a refresh passing new props does not restart the sequence.
  const [playing, setPlaying] = useState(animate);
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => setPlaying(false), SEQUENCE_MS);
    return () => clearTimeout(t);
  }, [playing]);

  if (rows.length === 0) {
    return (
      <p className={`text-vv-text2 ${size === "large" ? "text-3xl" : ""}`}>Nessun invitato in classifica.</p>
    );
  }

  const look = LOOK[size];
  const { left, center, right, rest } = podiumSlots(rows);
  const mine = (r: LeaderboardRow) => !!currentUserId && r.user_id === currentUserId;
  // Rank order in the DOM; CSS order puts them 2-1-3 on screen. Missing places keep their slot empty.
  const places: [Place, LeaderboardRow | null][] = [
    [1, center],
    [2, left],
    [3, right],
  ];

  return (
    <div className={`flex flex-col ${size === "large" ? "gap-10" : "gap-3"}`}>
      <ol className={`flex items-end justify-center ${look.gap}`} aria-label="Podio">
        {places.map(([place, r]) =>
          r ? (
            <li
              key={place}
              className={`flex min-w-0 flex-1 flex-col items-center text-center ${ORDER[place]} ${
                playing ? "motion-safe:animate-[vv-podium-rise_500ms_ease-out_both]" : ""
              }`}
              style={playing ? { animationDelay: `${DELAY_MS[place]}ms` } : undefined}
              data-testid={`podium-${place}`}
            >
              <span
                className={`mb-1 rounded-full ${
                  place === 1 ? "border-2 border-vv-violet shadow-[0_0_16px_rgb(168_85_247/0.6)]" : ""
                }`}
              >
                <Avatar url={r.avatar_url ?? null} name={publicName(r)} size={look.avatar[place]} tone="vv" />
              </span>
              <span className={`mb-1 max-w-full truncate text-vv-text ${look.name[place]}`}>
                {publicName(r)}
                {mine(r) && <span className="text-vv-text2"> (tu)</span>}
              </span>
              <span
                className={`flex w-full flex-col items-center justify-start rounded-t-xl rounded-b-sm border bg-vv-card pt-1.5 font-display font-bold ${look.bar[place]} ${BAR_BORDER[place]}`}
              >
                <span className={`${look.place[place]} ${place === 1 ? "text-vv-lilac" : "text-vv-text"}`}>
                  {place}°
                </span>
                <span className={`font-vv-sans font-normal text-vv-text2 ${look.points}`}>{r.points} PT</span>
              </span>
            </li>
          ) : (
            <li key={place} aria-hidden="true" className={`flex-1 ${ORDER[place]}`} />
          ),
        )}
      </ol>
      {rest.length > 0 && (
        <ol start={4} className={`flex flex-col ${size === "large" ? "gap-3" : "gap-1.5"}`}>
          {rest.map((r, i) => (
            <li
              key={r.user_id}
              className={`flex items-center border bg-vv-card ${look.row} ${
                mine(r) ? "border-vv-violet shadow-[0_0_10px_rgb(168_85_247/0.3)]" : "border-[#2c1f3d]"
              }`}
            >
              <span className="w-[1.7em] shrink-0 font-display font-bold text-vv-text2">{i + 4}</span>
              <Avatar url={r.avatar_url ?? null} name={publicName(r)} size={look.rowAvatar} tone="vv" />
              <span className="min-w-0 flex-1 truncate text-vv-text">
                {publicName(r)}
                {mine(r) && <span className="text-vv-text2"> (tu)</span>}
              </span>
              <span className="shrink-0 font-display font-bold text-vv-lilac">{r.points} PT</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
