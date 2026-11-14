import { guestLabel } from "@/lib/profile/label";
import { Suspense } from "react";
import Link from "next/link";
import { requireHost } from "@/lib/auth/require-host";
import { AudienceCard } from "@/components/host/AudienceCard";
import type { Audience } from "@/lib/missions/audience";

async function AudienceContent() {
  const { supabase } = await requireHost();
  const [{ data: missions }, { data: rows }, { data: guests }, { data: waves }] = await Promise.all([
    supabase
      .from("missions")
      .select("id, kind, title, audience, wave_id")
      .in("kind", ["individual", "group"])
      .eq("active", true)
      .order("kind")
      .order("id"),
    supabase.from("mission_audience").select("mission_id, user_id"),
    supabase.from("profiles").select("id, display_name, nickname").eq("is_host", false).eq("role", "guest").order("display_name"),
    supabase.from("waves").select("id, name"),
  ]);
  const waveName = new Map((waves ?? []).map((w) => [w.id as number, w.name as string]));
  const selected = new Map<number, string[]>();
  for (const r of rows ?? []) {
    const list = selected.get(r.mission_id as number) ?? [];
    list.push(r.user_id as string);
    selected.set(r.mission_id as number, list);
  }
  const guestList = (guests ?? []).map((g) => ({ id: g.id as string, name: guestLabel(g.display_name as string, (g.nickname as string | null) ?? null) }));

  return (
    <>
      <Link href="/host/missions" className="inline-flex min-h-11 items-center text-sm text-zinc-700 underline">
        ← Missioni
      </Link>
      <h1 className="text-2xl font-bold">Chi riceve cosa</h1>
      <p className="text-sm text-zinc-600">
        Per ogni missione scegli a chi può arrivare. Vale alla distribuzione e per chi arriva dopo.
      </p>
      {(missions ?? []).map((m) => {
        const ids = selected.get(m.id as number) ?? [];
        return (
          <AudienceCard
            key={`${m.id}-${m.audience}-${[...ids].sort().join(",")}`}
            mission={{
              id: m.id as number,
              title: (m.title as string | null) ?? "",
              kind: m.kind as "individual" | "group",
              wave: m.wave_id ? (waveName.get(m.wave_id as number) ?? null) : null,
              audience: m.audience as Audience,
              userIds: ids,
            }}
            guests={guestList}
          />
        );
      })}
      {!(missions ?? []).length && <p className="text-zinc-600">Nessuna missione attiva.</p>}
    </>
  );
}

export default function AudiencePage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <AudienceContent />
    </Suspense>
  );
}
