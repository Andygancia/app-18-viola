import { guestLabel } from "@/lib/profile/label";
import { Suspense } from "react";
import Link from "next/link";
import { requireHost } from "@/lib/auth/require-host";
import { AudienceCard } from "@/components/host/AudienceCard";
import type { Audience } from "@/lib/missions/audience";

async function AudienceContent() {
  const { supabase } = await requireHost();
  const [{ data: missions }, { data: rows }, { data: guests }] = await Promise.all([
    supabase
      .from("missions")
      .select("id, kind, title, audience, recipients, random_count")
      .in("kind", ["individual", "group", "duel"])
      .eq("active", true)
      .order("kind")
      .order("id"),
    supabase.from("mission_audience").select("mission_id, user_id"),
    supabase.from("profiles").select("id, display_name, nickname").eq("is_host", false).eq("role", "guest").order("display_name"),
  ]);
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
              kind: m.kind as "individual" | "group" | "duel",
              recipients:
                m.recipients === "all"
                  ? m.kind === "duel"
                    ? "Tutti, a coppie"
                    : "Tutti"
                  : m.recipients === "random"
                    ? `${m.random_count ?? 1} ${m.kind === "duel" ? "coppie " : ""}a caso`
                    : null,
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
