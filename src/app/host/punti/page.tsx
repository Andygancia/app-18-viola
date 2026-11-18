import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";
import { listBonusesCore } from "@/lib/bonus/manage";
import { guestLabel } from "@/lib/profile/label";
import { listMalusReportsCore, listMalusTypesCore } from "@/lib/malus/manage";
import { mergePointsHistory } from "@/lib/points/history";
import { createAdminClient } from "@/lib/supabase/admin";
import { PointsAdmin } from "@/components/host/PointsAdmin";

async function PointsPageContent() {
  const { supabase } = await requireHost();
  const admin = createAdminClient();
  const [{ data }, bonuses, reports, types, settings, saved] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, nickname")
      .eq("role", "guest")
      .eq("is_host", false)
      .is("disabled_at", null),
    listBonusesCore(admin),
    listMalusReportsCore(admin),
    listMalusTypesCore(admin),
    admin.from("event_settings").select("phase").eq("id", 1).single(),
    admin.from("saved_evenings").select("id", { count: "exact", head: true }),
  ]);
  const guests = (data ?? [])
    .map((g) => ({ id: g.id as string, label: guestLabel(g.display_name, g.nickname) }))
    .sort((a, b) => a.label.localeCompare(b.label, "it"));
  const warnSaved = settings.data?.phase === "finished" && (saved.count ?? 0) > 0;

  const history = mergePointsHistory(
    bonuses.map((h) => ({
      id: h.id,
      name: guestLabel(h.display_name, h.nickname),
      points: h.points,
      createdAt: h.created_at,
    })),
    reports.map((r) => ({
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
    })),
  );

  return (
    <>
      <h1 className="text-2xl font-bold">Assegna punti</h1>
      <PointsAdmin guests={guests} types={types} history={history} warnSavedEvenings={warnSaved} />
    </>
  );
}

export default function PointsPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <PointsPageContent />
    </Suspense>
  );
}
