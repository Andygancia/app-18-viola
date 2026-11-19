import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";
import { MalusTypesAdmin } from "@/components/host/MalusTypesAdmin";
import { listMalusTypesCore } from "@/lib/malus/manage";
import { createAdminClient } from "@/lib/supabase/admin";
import { InfoSectionForm } from "@/components/host/InfoSectionForm";
import Link from "next/link";
import { WelcomeTextForm } from "@/components/host/WelcomeTextForm";
import { BonusPointsTextForm } from "@/components/host/BonusPointsTextForm";

async function InfoPageContent() {
  const { supabase } = await requireHost();
  const { data } = await supabase
    .from("info_sections")
    .select("id, title, body, position, is_rule")
    .order("position");
  const sections = data ?? [];
  const { data: settings } = await supabase
    .from("event_settings")
    .select("bonus_points_text, welcome_text")
    .eq("id", 1)
    .maybeSingle();
  const malusTypes = await listMalusTypesCore(createAdminClient());
  const nextPosition = sections.reduce((m, s) => Math.max(m, s.position ?? 0), 0) + 1;

  return (
    <>
      <h1 className="text-2xl font-bold">Info e regole</h1>
      <WelcomeTextForm text={settings?.welcome_text ?? ""} />
      <Link href="/tutorial" className="text-sm font-medium text-zinc-900 underline">
        Anteprima tutorial
      </Link>
      <BonusPointsTextForm text={settings?.bonus_points_text ?? ""} />
      {sections.map((s) => (
        <InfoSectionForm
          key={s.id}
          section={{
            id: s.id,
            title: s.title ?? "",
            body: s.body ?? "",
            position: s.position ?? 0,
            is_rule: s.is_rule,
          }}
        />
      ))}
      <InfoSectionForm
        key={`new-${sections.length}`}
        section={{ title: "", body: "", position: nextPosition, is_rule: false }}
      />
      <MalusTypesAdmin types={malusTypes} />
    </>
  );
}

export default function InfoPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <InfoPageContent />
    </Suspense>
  );
}
