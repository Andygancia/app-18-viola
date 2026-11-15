import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";
import { listBonusesCore } from "@/lib/bonus/manage";
import { guestLabel } from "@/lib/profile/label";
import { createAdminClient } from "@/lib/supabase/admin";
import { BonusAdmin } from "@/components/host/BonusAdmin";

async function BonusPageContent() {
  const { supabase } = await requireHost();
  const [{ data }, history] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, nickname")
      .eq("role", "guest")
      .eq("is_host", false)
      .is("disabled_at", null),
    listBonusesCore(createAdminClient()),
  ]);
  const guests = (data ?? [])
    .map((g) => ({ id: g.id as string, label: guestLabel(g.display_name, g.nickname) }))
    .sort((a, b) => a.label.localeCompare(b.label, "it"));

  return (
    <>
      <h1 className="text-2xl font-bold">Bonus</h1>
      <BonusAdmin
        guests={guests}
        history={history.map((h) => ({
          id: h.id,
          name: guestLabel(h.display_name, h.nickname),
          points: h.points,
          createdAt: h.created_at,
        }))}
      />
    </>
  );
}

export default function BonusPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <BonusPageContent />
    </Suspense>
  );
}
