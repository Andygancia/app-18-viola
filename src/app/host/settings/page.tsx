import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";
import { PhaseControls } from "@/components/host/PhaseControls";
import { SettingsForm } from "@/components/host/SettingsForm";

async function SettingsPageContent() {
  const { supabase } = await requireHost();
  const { data } = await supabase
    .from("event_settings")
    .select(
      "phase, join_code, individual_per_player, group_size, max_songs_per_guest, auto_approve, leaderboard_visible",
    )
    .eq("id", 1)
    .maybeSingle();
  if (!data) return <p role="alert" className="text-red-600">Impostazioni non trovate.</p>;
  return (
    <>
      <h1 className="text-2xl font-bold">Impostazioni</h1>
      <PhaseControls phase={data.phase} />
      <SettingsForm settings={data} />
    </>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <SettingsPageContent />
    </Suspense>
  );
}
