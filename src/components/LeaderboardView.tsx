import { Avatar } from "@/components/Avatar";
import { publicName, type LeaderboardRow } from "@/lib/leaderboard";

const MEDALS = ["1°", "2°", "3°"];

export function LeaderboardView({
  rows,
  currentUserId,
  large = false,
  tone = "light",
}: {
  rows: LeaderboardRow[];
  currentUserId?: string;
  large?: boolean;
  /** "vv": the dark VV18 guest look; "light" is the host look (and its dark projector mode). */
  tone?: "light" | "vv";
}) {
  if (tone === "vv") return <VvLeaderboard rows={rows} currentUserId={currentUserId} />;
  if (rows.length === 0) {
    return <p className="text-zinc-600">Nessun invitato in classifica.</p>;
  }
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);
  const mine = (r: LeaderboardRow) => r.user_id === currentUserId;
  const dark = large;
  return (
    <div className={`flex flex-col ${large ? "gap-8" : "gap-4"}`}>
      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {podium.map((r, i) => (
          <li
            key={r.user_id}
            className={`rounded-xl border p-3 text-center ${
              mine(r) ? "border-amber-500 bg-amber-100 text-zinc-900" : dark ? "border-zinc-600 bg-zinc-800 text-white" : "border-zinc-200 bg-white text-zinc-900"
            }`}
          >
            <div className={large ? "text-5xl font-bold" : "text-2xl font-bold"}>{MEDALS[i]}</div>
            <div className="mt-1 flex items-center justify-center gap-2">
              <Avatar url={r.avatar_url ?? null} name={publicName(r)} size={large ? "lg" : "sm"} />
              <span className={large ? "text-4xl" : "text-lg"}>{publicName(r)}</span>
            </div>
            <div className={large ? "text-6xl font-bold" : "text-xl font-semibold"}>
              {r.points} pt
            </div>
          </li>
        ))}
      </ol>
      {rest.length > 0 && (
        <ol start={4} className="flex flex-col gap-1">
          {rest.map((r, i) => (
            <li
              key={r.user_id}
              className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                large ? "text-3xl" : ""
              } ${
                mine(r) ? "border-amber-500 bg-amber-100 text-zinc-900" : dark ? "border-zinc-600 bg-zinc-800 text-white" : "border-zinc-200 bg-white text-zinc-900"
              }`}
            >
              <span className="flex items-center gap-2">
                <span>{i + 4}.</span>
                <Avatar url={r.avatar_url ?? null} name={publicName(r)} size={large ? "lg" : "sm"} />
                <span>
                  {publicName(r)}
                  {mine(r) && " (tu)"}
                </span>
              </span>
              <span className="font-semibold">{r.points} pt</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Guest leaderboard on the VV18 theme: same data, the current user's row has a violet border. */
function VvLeaderboard({ rows, currentUserId }: { rows: LeaderboardRow[]; currentUserId?: string }) {
  if (rows.length === 0) {
    return <p className="text-vv-text2">Nessun invitato in classifica.</p>;
  }
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);
  const mine = (r: LeaderboardRow) => r.user_id === currentUserId;
  const border = (r: LeaderboardRow) =>
    mine(r) ? "border-vv-violet shadow-[0_0_20px_rgb(168_85_247/0.3)]" : "border-vv-violet/20";
  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col gap-3">
        {podium.map((r, i) => (
          <li
            key={r.user_id}
            className={`flex items-center gap-3 rounded-2xl border bg-vv-card p-4 ${border(r)}`}
          >
            <span
              className={`w-9 shrink-0 font-display text-2xl font-bold ${i === 0 ? "text-vv-violet" : "text-vv-lilac"}`}
            >
              {MEDALS[i]}
            </span>
            <Avatar url={r.avatar_url ?? null} name={publicName(r)} tone="vv" />
            <span className="min-w-0 flex-1 truncate text-base font-medium text-vv-text">
              {publicName(r)}
              {mine(r) && <span className="text-vv-text2"> (tu)</span>}
            </span>
            <span className="shrink-0 font-display text-xl font-bold text-vv-lilac">{r.points} PT</span>
          </li>
        ))}
      </ol>
      {rest.length > 0 && (
        <ol start={4} className="flex flex-col gap-2">
          {rest.map((r, i) => (
            <li
              key={r.user_id}
              className={`flex items-center gap-3 rounded-xl border bg-vv-card px-4 py-2.5 ${border(r)}`}
            >
              <span className="w-9 shrink-0 font-vv-mono text-sm text-vv-text2">{i + 4}.</span>
              <Avatar url={r.avatar_url ?? null} name={publicName(r)} tone="vv" />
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
