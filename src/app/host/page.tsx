import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";

async function count(
  q: PromiseLike<{ count: number | null }>,
): Promise<number> {
  return (await q).count ?? 0;
}

async function HostSummaryPageContent() {
  const { supabase } = await requireHost();
  const head = { count: "exact", head: true } as const;
  const [registered, present, rules, songs, played, settings] = await Promise.all([
    count(supabase.from("profiles").select("id", head).eq("is_host", false).eq("role", "guest")),
    count(
      supabase
        .from("profiles")
        .select("id", head)
        .eq("is_host", false)
        .eq("role", "guest")
        .not("checked_in_at", "is", null),
    ),
    count(supabase.from("profiles").select("id", head).eq("is_host", false).eq("role", "guest").not("rules_accepted_at", "is", null)),
    count(supabase.from("song_requests").select("id", head)),
    count(supabase.from("song_requests").select("id", head).eq("played", true)),
    supabase.from("event_settings").select("phase").eq("id", 1).maybeSingle(),
  ]);

  const phaseLabel: Record<string, string> = {
    arrival: "Arrivo",
    missions: "Missioni",
    finished: "Finita",
  };
  const phase = settings.data?.phase as string | undefined;

  const stats = [
    ["Invitati", registered],
    ["Presenti", present],
    ["Regole lette", rules],
    ["Canzoni proposte", songs],
    ["Canzoni suonate", played],
    ["Fase corrente", phase ? (phaseLabel[phase] ?? phase) : "-"],
  ] as const;

  return (
    <>
      <h1 className="text-2xl font-bold">Riepilogo</h1>
      <dl className="grid grid-cols-2 gap-3">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-zinc-200 bg-white p-4">
            <dt className="text-sm text-zinc-600">{label}</dt>
            <dd className="text-2xl font-bold text-zinc-900">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export default function HostSummaryPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <HostSummaryPageContent />
    </Suspense>
  );
}
