import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Phase } from "@/lib/types";
import { PhaseListener } from "@/components/guest/PhaseListener";
import { MissionList } from "@/components/guest/MissionList";
import { loadMissions } from "@/lib/missions/load";
import { NotificationBell } from "@/components/guest/NotificationBell";
import { NotificationListener } from "@/components/guest/NotificationListener";
import { PushOptIn } from "@/components/guest/PushOptIn";
import { isPasskeyConfigured } from "@/lib/auth/passkey";
import { PasskeyOffer } from "@/components/guest/PasskeyOffer";
import { RulesCard } from "@/components/guest/RulesCard";
import { SongForm } from "@/components/guest/SongForm";
import { SongList } from "@/components/guest/SongList";
import { ProfileSetup } from "@/components/guest/ProfileSetup";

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

  const [profileRes, settingsRes, sectionsRes, songsRes, passkeysRes, notifRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name, rules_accepted_at, is_host, nickname, avatar_path, role")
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
      .select("id, title, artist")
      .order("created_at"),
    supabase.from("passkeys").select("id", { count: "exact", head: true }),
    supabase
      .from("notifications")
      .select("id, title, body, created_at, read_at")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const profile = profileRes.data;
  const isHost = !!(profile as { is_host?: boolean } | null)?.is_host;
  const settings = settingsRes.data;
  if (!profile || !settings) return <ProfileError />;
  // Access users only ever see the entry QR.
  if (!isHost && profile.role === "access") redirect("/accesso");

  const avatarUrl = profile.avatar_path
    ? ((await supabase.storage.from("avatars").createSignedUrl(profile.avatar_path, 3600)).data?.signedUrl ?? null)
    : null;

  // First access: a guest picks a nickname before anything else, rules included.
  if (!isHost && !profile.nickname) {
    return <ProfileSetup mode="setup" initialNickname={null} avatarUrl={avatarUrl} />;
  }

  const phase = settings.phase as Phase;
  const sections = sectionsRes.data ?? [];
  const songs = songsRes.data ?? [];
  const missions = phase === "arrival" ? null : await loadMissions(supabase, auth.user.id);
  // my_points works even while the leaderboard is hidden.
  const { data: myPoints } = phase === "arrival" ? { data: null } : await supabase.rpc("my_points");

  return (
    <>
      <PhaseListener initialPhase={phase} />
      <NotificationListener />
      <NotificationBell items={notifRes.data ?? []} />
      <h1 className="text-2xl font-bold">Ciao {profile.nickname ?? profile.display_name}!</h1>
      {isHost && (
        <Link href="/host" className="self-start rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-900">
          Area host
        </Link>
      )}
      <PushOptIn />
      <PasskeyOffer configured={isPasskeyConfigured()} hasPasskey={(passkeysRes.count ?? 0) > 0} />
      {phase === "arrival" ? (
        <>
          <RulesCard sections={sections} accepted={!!profile.rules_accepted_at} />
          {songs.length < settings.max_songs_per_guest ? (
            <SongForm count={songs.length} max={settings.max_songs_per_guest} />
          ) : (
            <p className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
              Hai proposto tutte le tue canzoni ({songs.length}/{settings.max_songs_per_guest}). Se vuoi
              cambiarne una, eliminala qui sotto.
            </p>
          )}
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
      <ProfileSetup mode="edit" initialNickname={profile.nickname} avatarUrl={avatarUrl} />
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
