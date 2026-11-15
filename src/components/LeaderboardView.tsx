import { Avatar } from "@/components/Avatar";
import { publicName, type LeaderboardRow } from "@/lib/leaderboard";

const MEDALS = ["1°", "2°", "3°"];

/** Host leaderboard (light). Guests and the projector use the VV18 <Podium>. */
export function LeaderboardView({ rows, currentUserId }: { rows: LeaderboardRow[]; currentUserId?: string }) {
  if (rows.length === 0) {
    return <p className="text-zinc-600">Nessun invitato in classifica.</p>;
  }
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);
  const mine = (r: LeaderboardRow) => r.user_id === currentUserId;
  return (
    <div className="flex flex-col gap-4">
      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {podium.map((r, i) => (
          <li
            key={r.user_id}
            className={`rounded-xl border p-3 text-center ${
              mine(r) ? "border-amber-500 bg-amber-100 text-zinc-900" : "border-zinc-200 bg-white text-zinc-900"
            }`}
          >
            <div className="text-2xl font-bold">{MEDALS[i]}</div>
            <div className="mt-1 flex items-center justify-center gap-2">
              <Avatar url={r.avatar_url ?? null} name={publicName(r)} size="sm" />
              <span className="text-lg">{publicName(r)}</span>
            </div>
            <div className="text-xl font-semibold">{r.points} pt</div>
          </li>
        ))}
      </ol>
      {rest.length > 0 && (
        <ol start={4} className="flex flex-col gap-1">
          {rest.map((r, i) => (
            <li
              key={r.user_id}
              className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                mine(r) ? "border-amber-500 bg-amber-100 text-zinc-900" : "border-zinc-200 bg-white text-zinc-900"
              }`}
            >
              <span className="flex items-center gap-2">
                <span>{i + 4}.</span>
                <Avatar url={r.avatar_url ?? null} name={publicName(r)} size="sm" />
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
