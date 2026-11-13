import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";
import { WaveCard, type Wave } from "@/components/host/WaveCard";

async function WavesContent() {
  const { supabase } = await requireHost();
  const [{ data: waves }, { data: missions }, { data: assignments }] = await Promise.all([
    supabase
      .from("waves")
      .select("id, name, status, scheduled_at, released_at, target_mode, target_count")
      .order("id"),
    supabase.from("missions").select("id, wave_id").not("wave_id", "is", null),
    supabase.from("assignments").select("mission_id, missions!inner(wave_id)").not("missions.wave_id", "is", null),
  ]);
  const missionCount = new Map<number, number>();
  for (const m of missions ?? []) {
    missionCount.set(m.wave_id as number, (missionCount.get(m.wave_id as number) ?? 0) + 1);
  }
  const assignmentCount = new Map<number, number>();
  for (const a of assignments ?? []) {
    const mm = (Array.isArray(a.missions) ? a.missions[0] : a.missions) as { wave_id: number } | null;
    if (mm) assignmentCount.set(mm.wave_id, (assignmentCount.get(mm.wave_id) ?? 0) + 1);
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Ondate</h1>
      <p className="text-sm text-zinc-600">
        Un&apos;ondata raggruppa missioni individuali o di gruppo che compaiono tutte insieme, a
        un orario o quando premi &quot;Lancia ora&quot;. Si assegna la missione a un&apos;ondata dalla
        pagina Missioni.
      </p>
      <WaveCard
        key="new"
        wave={{
          name: "",
          status: "draft",
          scheduled_at: null,
          released_at: null,
          target_mode: "all",
          target_count: null,
        }}
      />
      {(waves ?? []).map((w) => (
        <WaveCard
          key={`${w.id}-${w.name}-${w.status}-${w.scheduled_at}-${w.target_mode}-${w.target_count}`}
          wave={
            {
              ...w,
              missionCount: missionCount.get(w.id as number) ?? 0,
              assignmentCount: assignmentCount.get(w.id as number) ?? 0,
            } as Wave
          }
        />
      ))}
    </>
  );
}

export default function WavesPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <WavesContent />
    </Suspense>
  );
}
