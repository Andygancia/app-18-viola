import { guestLabel } from "@/lib/profile/label";
import { Suspense } from "react";
import Link from "next/link";
import { requireHost } from "@/lib/auth/require-host";
import { MissionForm } from "@/components/host/MissionForm";
import { MissionsTable } from "@/components/host/MissionsTable";
import type { Audience } from "@/lib/missions/audience";

const TABS = [
  { kind: "individual", label: "Individuali" },
  { kind: "specific", label: "Specifiche" },
  { kind: "group", label: "Di gruppo" },
  { kind: "duel", label: "Duelli" },
] as const;

async function MissionsContent({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const { supabase } = await requireHost();
  const params = await searchParams;
  const kind = TABS.find((t) => t.kind === params.kind)?.kind ?? "individual";

  const [{ data: missions }, { data: guests }, { data: allSpecific }, { data: audienceRows }] = await Promise.all([
    supabase
      .from("missions")
      .select(
        "id, kind, title, description, points, requires_photo, target_user_id, active, duration_minutes, deadline_at, recipients, random_count, auto_approve, audience",
      )
      .eq("kind", kind)
      .order("id"),
    supabase.from("profiles").select("id, display_name, nickname").eq("is_host", false).eq("role", "guest").order("display_name"),
    supabase.from("missions").select("target_user_id").eq("kind", "specific"),
    supabase.from("mission_audience").select("mission_id, user_id"),
  ]);
  const audienceIds = new Map<number, string[]>();
  for (const r of audienceRows ?? []) {
    const list = audienceIds.get(r.mission_id as number) ?? [];
    list.push(r.user_id as string);
    audienceIds.set(r.mission_id as number, list);
  }
  const guestList = (guests ?? []).map((g) => ({ id: g.id, display_name: guestLabel(g.display_name, g.nickname) }));
  const covered = new Set((allSpecific ?? []).map((m) => m.target_user_id));
  const without = guestList.filter((g) => !covered.has(g.id));

  return (
    <>
      <h1 className="text-2xl font-bold">Missioni</h1>
      <div className="flex flex-wrap gap-2 text-sm">
        {TABS.map((t) => (
          <Link
            key={t.kind}
            href={`/host/missions?kind=${t.kind}`}
            className={`rounded-full border px-3 py-1.5 ${t.kind === kind ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-900"}`}
          >
            {t.label}
          </Link>
        ))}
      </div>
      {kind === "specific" && (
        <section className="rounded-xl border border-zinc-200 bg-white p-3 text-zinc-900">
          <h2 className="font-semibold">Senza missione specifica ({without.length})</h2>
          <p className="text-sm text-zinc-600">
            {without.length ? without.map((g) => g.display_name).join(", ") : "Tutti hanno una missione specifica."}
          </p>
        </section>
      )}
      <MissionForm
        key={`new-${kind}`}
        mission={{
          kind,
          title: "",
          description: "",
          points: 10,
          requires_photo: true,
          target_user_id: null,
          active: true,
          auto_approve: false,
          audience: "all",
          audience_user_ids: [],
        }}
        guests={guestList}
      />
      <MissionsTable
        key={kind}
        missions={(missions ?? []).map((m) => {
          const ids = audienceIds.get(m.id as number) ?? [];
          return {
            formKey: `${m.id}-${m.auto_approve}-${m.audience}-${[...ids].sort().join(",")}-${m.title}-${m.points}-${m.active}-${m.target_user_id}-${m.duration_minutes}-${m.deadline_at}-${m.recipients}-${m.random_count}`,
            mission: {
              id: m.id as number,
              kind: m.kind,
              title: m.title ?? "",
              description: m.description ?? "",
              points: m.points,
              requires_photo: m.requires_photo,
              target_user_id: m.target_user_id,
              active: m.active,
              duration_minutes: m.duration_minutes,
              deadline_at: m.deadline_at,
              recipients: m.recipients,
              random_count: m.random_count,
              auto_approve: m.auto_approve,
              audience: m.audience as Audience,
              audience_user_ids: ids,
            },
          };
        })}
        guests={guestList}
      />
    </>
  );
}

export default function MissionsPage({ searchParams }: PageProps<"/host/missions">) {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <MissionsContent searchParams={searchParams} />
    </Suspense>
  );
}
