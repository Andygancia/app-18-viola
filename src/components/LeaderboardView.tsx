import { Avatar } from "@/components/Avatar";
import { publicName, type LeaderboardRow } from "@/lib/leaderboard";

const MEDALS = ["1°", "2°", "3°"];

export function LeaderboardView({
  rows,
  currentUserId,
  large = false,
}: {
  rows: LeaderboardRow[];
  currentUserId?: string;
  large?: boolean;
}) {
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
