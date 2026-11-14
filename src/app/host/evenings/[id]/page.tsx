import { guestLabel } from "@/lib/profile/label";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DeleteEveningButton } from "@/components/host/EveningAdmin";
import { requireHost } from "@/lib/auth/require-host";

const timeFmt = new Intl.DateTimeFormat("it-IT", { timeStyle: "short", timeZone: "Europe/Rome" });
const dateFmt = new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "UTC" });

async function EveningContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const { supabase } = await requireHost();
  const { data: evening } = await supabase
    .from("saved_evenings")
    .select("id, name, event_date")
    .eq("id", Number(id))
    .maybeSingle();
  if (!evening) notFound();
  const { data } = await supabase
    .from("saved_evening_guests")
    .select("id, display_name, nickname, checked_in_at, points, completed, rank")
    .eq("evening_id", evening.id)
    .order("rank")
    .order("display_name");
  const rows = data ?? [];

  return (
    <>
      <Link href="/host/evenings" className="text-sm text-zinc-700 underline">
        Tutte le serate
      </Link>
      <h1 className="text-2xl font-bold">{evening.name}</h1>
      <p className="text-zinc-600">{dateFmt.format(new Date(`${evening.event_date}T00:00:00Z`))}</p>
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm text-zinc-900">
          <thead className="bg-zinc-100 text-zinc-700">
            <tr>
              <th className="p-2">Pos.</th>
              <th className="p-2">Nome</th>
              <th className="p-2">Arrivato alle</th>
              <th className="p-2">Punti</th>
              <th className="p-2">Missioni</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-zinc-200">
                <td className="p-2">{r.rank}</td>
                <td className="p-2">{guestLabel(r.display_name, r.nickname)}</td>
                <td className="p-2">
                  {r.checked_in_at ? timeFmt.format(new Date(r.checked_in_at)) : "non arrivato"}
                </td>
                <td className="p-2">{r.points}</td>
                <td className="p-2">{r.completed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <DeleteEveningButton id={evening.id} redirectTo="/host/evenings" />
      </div>
    </>
  );
}

export default function EveningDetailPage(props: PageProps<"/host/evenings/[id]">) {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <EveningContent params={props.params} />
    </Suspense>
  );
}
