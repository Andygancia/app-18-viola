import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Phase } from "@/lib/types";
import { PhaseListener } from "@/components/guest/PhaseListener";
import { MissionList } from "@/components/guest/MissionList";
import { loadMissions } from "@/lib/missions/load";
import { PasskeyOffer } from "@/components/guest/PasskeyOffer";
import { RulesCard } from "@/components/guest/RulesCard";
import { SongForm } from "@/components/guest/SongForm";
import { SongList } from "@/components/guest/SongList";

function ProfileError() {
  return (
    <p role="alert" className="text-red-600">
      Non riusciamo a trovare il tuo profilo.{" "}
      <Link href="/login" className="underline">
        Accedi di nuovo
      </Link>
    </p>
  );
}

async function HomeContent() {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return <ProfileError />;

  const [profileRes, settingsRes, sectionsRes, songsRes, passkeysRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name, rules_accepted_at")
      .eq("id", auth.user.id)
      .maybeSingle(),
    supabase
      .from("event_settings")
      .select("phase, max_songs_per_guest")
      .eq("id", 1)
      .maybeSingle(),
    supabase
      .from("info_sections")
      .select("id, title, body, is_rule")
      .order("position"),
    supabase
      .from("song_requests")
      .select("id, title, artist, link")
      .order("created_at"),
    supabase.from("passkeys").select("id", { count: "exact", head: true }),
  ]);

  const profile = profileRes.data;
  const settings = settingsRes.data;
  if (!profile || !settings) return <ProfileError />;

  const phase = settings.phase as Phase;
  const sections = sectionsRes.data ?? [];
  const songs = songsRes.data ?? [];
  const missions = phase === "arrival" ? null : await loadMissions(supabase, auth.user.id);
  // my_points works even while the leaderboard is hidden.
  const { data: myPoints } = phase === "arrival" ? { data: null } : await supabase.rpc("my_points");

  return (
    <>
      <PhaseListener initialPhase={phase} />
      <h1 className="text-2xl font-bold">Ciao {profile.display_name}!</h1>
      <PasskeyOffer hasPasskey={(passkeysRes.count ?? 0) > 0} />
      {phase === "arrival" ? (
        <>
          <RulesCard sections={sections} accepted={!!profile.rules_accepted_at} />
          <SongForm count={songs.length} max={settings.max_songs_per_guest} />
          <SongList songs={songs} />
        </>
      ) : (
        <>
          <RulesCard sections={sections} accepted collapsible />
          <p className="flex items-center justify-between rounded-xl border border-zinc-200 bg-white p-3 text-zinc-900">
            <span>
              I tuoi punti: <strong>{typeof myPoints === "number" ? myPoints : 0}</strong>
            </span>
            <Link href="/leaderboard" className="underline">
              Classifica
            </Link>
          </p>
          {missions && <MissionList data={missions} phase={phase} serverNow={new Date().toISOString()} />}
        </>
      )}
    </>
  );
}

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-4 px-4 py-8">
      <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
        <HomeContent />
      </Suspense>
    </main>
  );
}
