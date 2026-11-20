import Link from "next/link";
import { Suspense } from "react";
import { DeleteEveningButton, SaveEveningForm } from "@/components/host/EveningAdmin";
import { requireHost } from "@/lib/auth/require-host";

// Salva serata copies every proof photo inside its server action: give it room on Vercel.
export const maxDuration = 300;

const dateFmt = new Intl.DateTimeFormat("it-IT", { dateStyle: "long", timeZone: "UTC" });

async function EveningsContent() {
  const { supabase } = await requireHost();
  const { data } = await supabase
    .from("saved_evenings")
    .select("id, name, event_date, saved_evening_guests(checked_in_at)")
    .order("event_date", { ascending: false })
    .order("id", { ascending: false });
  const evenings = data ?? [];

  return (
    <>
      <h1 className="hv-page-title">Serate salvate</h1>
      <SaveEveningForm />
      {evenings.length === 0 ? (
        <p className="text-vv-text2">Nessuna serata salvata.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {evenings.map((e) => {
            const guests = (e.saved_evening_guests ?? []) as { checked_in_at: string | null }[];
            const arrived = guests.filter((g) => g.checked_in_at !== null).length;
            return (
              <li
                key={e.id}
                className="hv-card flex items-center justify-between gap-2"
              >
                <Link href={`/host/evenings/${e.id}`} className="flex flex-col">
                  <span className="font-semibold">{e.name}</span>
                  <span className="text-sm text-vv-text2">
                    {dateFmt.format(new Date(`${e.event_date}T00:00:00Z`))} · {guests.length} invitati ·{" "}
                    {arrived} arrivati
                  </span>
                </Link>
                <DeleteEveningButton id={e.id} />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default function EveningsPage() {
  return (
    <Suspense fallback={<p className="text-vv-text2">Caricamento...</p>}>
      <EveningsContent />
    </Suspense>
  );
}
