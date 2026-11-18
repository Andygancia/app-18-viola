import { Avatar } from "@/components/Avatar";
import { publicName, type LeaderboardRow } from "@/lib/leaderboard";
import { podiumSlots } from "@/lib/vv/podium";
import { isRevealed, splitColumns } from "@/lib/vv/reveal-order";

type Size = "normal" | "large";
type Layout = "stack" | "projector";
type Place = 1 | 2 | 3;

const RISE = "motion-safe:animate-[vv-podium-rise_500ms_ease-out_both]";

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

/** Lower bars for the projector layout, so 20 guests fit in 1080p with the header. */
const PROJECTOR_BAR: Record<Place, string> = { 1: "h-[200px]", 2: "h-[140px]", 3: "h-[110px]" };
const PROJECTOR_ROW = "gap-4 rounded-xl px-5 py-1.5 text-2xl";

const BAR_BORDER: Record<Place, string> = {
  1: "border-vv-violet shadow-[0_0_18px_rgb(168_85_247/0.4)]",
  2: "border-vv-lilac",
  3: "border-[#6b4f8a]",
};

/** Visual order: 2nd left, 1st centre, 3rd right (the DOM keeps rank order for screen readers). */
const ORDER: Record<Place, string> = { 1: "order-2", 2: "order-1", 3: "order-3" };

/**
 * VV18 podium plus the list from position 4. `revealed` is how many places are uncovered so far,
 * counted from last place upwards: hidden places stay `invisible` (they keep their space, so the
 * layout never jumps) and a revealed place plays the entrance animation (motion-safe). Leaving
 * `revealed` undefined shows everything at once, without animation. `layout="projector"` is the
 * compact big-screen variant: a lower podium and the list from 4th on in two columns.
 */
export function Podium({
  rows,
  currentUserId,
  size = "normal",
  layout = "stack",
  revealed,
}: {
  rows: LeaderboardRow[];
  currentUserId?: string;
  size?: Size;
  layout?: Layout;
  revealed?: number;
}) {
  if (rows.length === 0) {
    return (
      <p className={`text-vv-text2 ${size === "large" ? "text-3xl" : ""}`}>Nessun invitato in classifica.</p>
    );
  }

  const projector = layout === "projector";
  const look = LOOK[size];
  const bar = projector ? PROJECTOR_BAR : look.bar;
  const { left, center, right, rest } = podiumSlots(rows);
  const mine = (r: LeaderboardRow) => !!currentUserId && r.user_id === currentUserId;
  const shown = (position: number) =>
    revealed === undefined || isRevealed(position, revealed, rows.length);
  // Classes for one place: hidden keeps its space, a freshly shown one animates (only when driven).
  const visibility = (position: number) =>
    !shown(position) ? "invisible" : revealed !== undefined ? RISE : "";
  // Rank order in the DOM; CSS order puts them 2-1-3 on screen. Missing places keep their slot empty.
  const places: [Place, LeaderboardRow | null][] = [
    [1, center],
    [2, left],
    [3, right],
  ];
  const glow = (place: Place, strong: string, soft: string) =>
    place !== 1 ? "" : revealed !== undefined && shown(1) ? strong : soft;

  const renderRow = (r: LeaderboardRow, position: number) => (
    <li
      key={r.user_id}
      value={position}
      className={`flex items-center border bg-vv-card ${projector ? PROJECTOR_ROW : look.row} ${visibility(position)} ${
        mine(r) ? "border-vv-violet shadow-[0_0_10px_rgb(168_85_247/0.3)]" : "border-[#2c1f3d]"
      }`}
      data-testid={`rank-${position}`}
      data-revealed={shown(position)}
    >
      <span className="w-[1.7em] shrink-0 font-display font-bold text-vv-text2">{position}</span>
      <Avatar
        url={r.avatar_url ?? null}
        name={publicName(r)}
        size={projector ? "sm" : look.rowAvatar}
        tone="vv"
      />
      <span className="min-w-0 flex-1 truncate text-vv-text">
        {publicName(r)}
        {mine(r) && <span className="text-vv-text2"> (tu)</span>}
      </span>
      <span className="shrink-0 font-display font-bold text-vv-lilac">{r.points} PT</span>
    </li>
  );

  const listGap = size === "large" ? (projector ? "gap-2" : "gap-3") : "gap-1.5";
  const [colLeft, colRight] = projector ? splitColumns(rest) : [rest, []];

  return (
    <div className={`flex flex-col ${size === "large" ? (projector ? "gap-6" : "gap-10") : "gap-3"}`}>
      <ol className={`flex items-end justify-center ${look.gap}`} aria-label="Podio">
        {places.map(([place, r]) =>
          r ? (
            <li
              key={place}
              className={`flex min-w-0 flex-1 flex-col items-center text-center ${ORDER[place]} ${visibility(place)}`}
              data-testid={`podium-${place}`}
              data-revealed={shown(place)}
            >
              <span
                className={`mb-1 rounded-full ${
                  place === 1
                    ? `border-2 border-vv-violet ${glow(1, "shadow-[0_0_40px_rgb(168_85_247/0.8)]", "shadow-[0_0_16px_rgb(168_85_247/0.6)]")}`
                    : ""
                }`}
              >
                <Avatar
                  url={r.avatar_url ?? null}
                  name={publicName(r)}
                  size={projector ? "xl" : look.avatar[place]}
                  tone="vv"
                />
              </span>
              <span className={`mb-1 max-w-full truncate text-vv-text ${look.name[place]}`}>
                {publicName(r)}
                {mine(r) && <span className="text-vv-text2"> (tu)</span>}
              </span>
              <span
                className={`flex w-full flex-col items-center justify-start rounded-t-xl rounded-b-sm border bg-vv-card pt-1.5 font-display font-bold ${bar[place]} ${BAR_BORDER[place]} ${glow(place, "shadow-[0_0_40px_rgb(168_85_247/0.8)]", "")}`}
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
      {rest.length > 0 &&
        (projector ? (
          <div className="grid grid-cols-2 gap-x-8">
            <ol start={4} className={`flex flex-col ${listGap}`}>
              {colLeft.map((r, i) => renderRow(r, i + 4))}
            </ol>
            <ol start={4 + colLeft.length} className={`flex flex-col ${listGap}`}>
              {colRight.map((r, i) => renderRow(r, i + 4 + colLeft.length))}
            </ol>
          </div>
        ) : (
          <ol start={4} className={`flex flex-col ${listGap}`}>
            {rest.map((r, i) => renderRow(r, i + 4))}
          </ol>
        ))}
    </div>
  );
}
