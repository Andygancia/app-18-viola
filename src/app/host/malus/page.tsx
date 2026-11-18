import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";
import { guestLabel } from "@/lib/profile/label";
import { listMalusReportsCore, listMalusTypesCore } from "@/lib/malus/manage";
import { createAdminClient } from "@/lib/supabase/admin";
import { MalusAdmin } from "@/components/host/MalusAdmin";

async function MalusPageContent() {
  const { supabase } = await requireHost();
  const admin = createAdminClient();
  const [{ data }, reports, types, settings, saved] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, nickname")
      .eq("role", "guest")
      .eq("is_host", false)
      .is("disabled_at", null),
    listMalusReportsCore(admin),
    listMalusTypesCore(admin),
    admin.from("event_settings").select("phase").eq("id", 1).single(),
    admin.from("saved_evenings").select("id", { count: "exact", head: true }),
  ]);
  const guests = (data ?? [])
    .map((g) => ({ id: g.id as string, label: guestLabel(g.display_name, g.nickname) }))
    .sort((a, b) => a.label.localeCompare(b.label, "it"));
  const warnSaved = settings.data?.phase === "finished" && (saved.count ?? 0) > 0;

  return (
    <>
      <h1 className="text-2xl font-bold">Malus</h1>
      <MalusAdmin
        guests={guests}
        types={types}
        reports={reports.map((r) => ({
          id: r.id,
          target: guestLabel(r.target_name, r.target_nickname),
          reporter: r.reporter_name !== null ? guestLabel(r.reporter_name, r.reporter_nickname) : null,
          title: r.title,
          points: r.points,
          note: r.note,
          status: r.status,
          createdAt: r.created_at,
          contestedAt: r.contested_at,
          contestNote: r.contest_note,
          penaltyTo:
            r.status === "annulled" && r.reporter_name !== null
              ? guestLabel(r.reporter_name, r.reporter_nickname)
              : r.status === "confirmed"
                ? guestLabel(r.target_name, r.target_nickname)
                : null,
        }))}
        warnSavedEvenings={warnSaved}
      />
    </>
  );
}

export default function MalusPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <MalusPageContent />
    </Suspense>
  );
}
