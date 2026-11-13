import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";
import { ToggleButton } from "@/components/host/ToggleButton";
import { setCheckedIn } from "../actions";

const fmt = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Rome",
});

async function GuestsPageContent() {
  const { supabase } = await requireHost();
  const { data } = await supabase
    .from("profiles")
    .select("id, username, display_name, checked_in_at, rules_accepted_at, is_host")
    .order("created_at");
  const guests = data ?? [];
  const { data: board } = await supabase.rpc("leaderboard");
  const points = new Map<string, number>(
    ((board ?? []) as { user_id: string; points: number }[]).map((r) => [r.user_id, r.points]),
  );

  return (
    <>
      <h1 className="text-2xl font-bold">Invitati ({guests.length})</h1>
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm text-zinc-900">
          <thead className="bg-zinc-100 text-zinc-700">
            <tr>
              <th className="p-2">Nome</th>
              <th className="p-2">Username</th>
              <th className="p-2">Punti</th>
              <th className="p-2">Check-in</th>
              <th className="p-2">Regole</th>
              <th className="p-2">Presenza</th>
            </tr>
          </thead>
          <tbody>
            {guests.map((g) => (
              <tr key={g.id} className="border-t border-zinc-200">
                <td className="p-2">{g.display_name}</td>
                <td className="p-2">{g.username}</td>
                <td className="p-2">{g.is_host ? "-" : (points.get(g.id) ?? 0)}</td>
                <td className="p-2">
                  {g.checked_in_at ? fmt.format(new Date(g.checked_in_at)) : "-"}
                </td>
                <td className="p-2">{g.rules_accepted_at ? "Lette" : "No"}</td>
                <td className="p-2">
                  <ToggleButton
                    on={!!g.checked_in_at}
                    labelOn="Presente"
                    labelOff="Assente"
                    action={setCheckedIn.bind(null, g.id)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function GuestsPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <GuestsPageContent />
    </Suspense>
  );
}
