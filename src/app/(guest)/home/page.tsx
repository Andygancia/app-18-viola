import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/vv/PageSkeleton";
import { createClient } from "@/lib/supabase/server";
import type { Phase } from "@/lib/types";
import { MissionList } from "@/components/guest/MissionList";
import { loadMissions, type MissionData } from "@/lib/missions/load";
import { flattenMissions, missionCounters } from "@/lib/missions/active";
import { ActiveMissionCard } from "@/components/vv/ActiveMissionCard";
import { MiniTimer } from "@/components/vv/MiniTimer";
import { RulesCard, type InfoSection } from "@/components/guest/RulesCard";
import { SongForm } from "@/components/guest/SongForm";
import { SongList } from "@/components/guest/SongList";
import { ProfileSetup } from "@/components/guest/ProfileSetup";
import { ExpandCard } from "@/components/vv/ExpandCard";
import { IconMusic } from "@/components/vv/icons";

function ProfileError() {
  return (
    <p role="alert" className="vv-card text-vv-ko">
      Non riusciamo a trovare il tuo profilo.{" "}
      <Link href="/login" className="text-vv-lilac underline">
        Accedi di nuovo
      </Link>
    </p>
  );
}

const COUNTERS = [
  { key: "inCorso", label: "IN CORSO", color: "text-vv-text" },
  { key: "fatte", label: "FATTE", color: "text-vv-ok" },
  { key: "inRevisione", label: "IN REVISIONE", color: "text-vv-warn" },
] as const;

/** Missions phase: mini timer, most urgent mission, counters, rules (closed). */
function MissionsHome({
  missions,
  sections,
  serverNow,
}: {
  missions: MissionData;
  sections: InfoSection[];
  serverNow: string;
}) {
  const cards = flattenMissions(missions);
  const counters = missionCounters(cards, Date.parse(serverNow));
  return (
    <>
      <MiniTimer missions={cards} serverNow={serverNow} />
      <ActiveMissionCard missions={cards} serverNow={serverNow} teamName={missions.teamName} />
      <ul aria-label="Le tue missioni" className="grid grid-cols-3 gap-2">
        {COUNTERS.map((c) => (
          <li
            key={c.key}
            className="flex flex-col items-center gap-0.5 rounded-xl border border-[#2c1f3d] bg-vv-card px-1 py-2.5 text-center"
          >
            <span className={`font-display text-xl font-bold ${c.color}`}>{counters[c.key]}</span>
            <span className="font-vv-mono text-[10px] tracking-[0.5px] text-vv-text2">{c.label}</span>
          </li>
        ))}
      </ul>
      <RulesCard sections={sections} accepted collapsible />
    </>
  );
}

async function HomeContent() {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return <ProfileError />;

  const [profileRes, settingsRes, sectionsRes, songsRes] = await Promise.all([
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
  ]);

  const profile = profileRes.data;
  const isHost = !!(profile as { is_host?: boolean } | null)?.is_host;
  const settings = settingsRes.data;
  if (!profile || !settings) return <ProfileError />;
  // Access users only ever see the entry QR.
  if (!isHost && profile.role === "access") redirect("/accesso");

  // First access: a guest picks a nickname before anything else, rules included.
  // The shell (header, tabs) is not shown yet: the layout renders this page alone.
  if (!isHost && !profile.nickname) {
    const avatarUrl = profile.avatar_path
      ? ((await supabase.storage.from("avatars").createSignedUrl(profile.avatar_path, 3600)).data?.signedUrl ?? null)
      : null;
    return <ProfileSetup mode="setup" initialNickname={null} avatarUrl={avatarUrl} />;
  }

  const phase = settings.phase as Phase;
  const sections = sectionsRes.data ?? [];
  const songs = songsRes.data ?? [];
  const missions = phase === "arrival" ? null : await loadMissions(supabase, auth.user.id);
  // my_points works even while the leaderboard is hidden. During missions the header shows them.
  const { data: myPoints } = phase === "finished" ? await supabase.rpc("my_points") : { data: null };
  const serverNow = new Date().toISOString();

  const name = profile.nickname ?? profile.display_name;
  const max = settings.max_songs_per_guest;

  return (
    <>
      <h1 className="sr-only">Home</h1>
      {phase === "arrival" ? (
        <>
          <section className="vv-card px-4 py-[26px] text-center shadow-[0_0_24px_rgb(168_85_247/0.25)]">
            <div
              aria-hidden="true"
              className="mx-auto mb-3 h-[54px] w-[54px] rounded-full border-2 border-vv-violet shadow-[0_0_0_8px_rgb(168_85_247/0.12),0_0_0_16px_rgb(168_85_247/0.06)] motion-safe:animate-[vv-pulse_2.4s_ease-in-out_infinite]"
            />
            <p className="vv-label">SISTEMA ATTIVO</p>
            <h2 className="mb-1.5 mt-2 font-display text-xl font-bold tracking-wide text-vv-text">
              SEGNALE IN ARRIVO...
            </h2>
            <p className="text-sm text-vv-text2">Sarai avvisato quando verrà attivata una missione.</p>
          </section>
          <RulesCard sections={sections} accepted={!!profile.rules_accepted_at} />
          <ExpandCard
            icon={<IconMusic size={18} />}
            title="Proponi una canzone"
            meta={
              <span className="font-vv-mono">
                <span className="sr-only">Canzoni proposte: </span>
                {songs.length}/{max}
              </span>
            }
          >
            {songs.length < max ? (
              <SongForm />
            ) : (
              <p className="rounded-xl border border-vv-violet/20 bg-vv-card2 p-3 text-sm text-vv-text2">
                Hai proposto tutte le tue canzoni ({songs.length}/{max}). Se vuoi cambiarne una,
                eliminala qui sotto.
              </p>
            )}
            <SongList songs={songs} />
          </ExpandCard>
          <section className="vv-card flex items-center justify-between gap-3">
            <p className="flex items-center font-vv-mono text-[13px] tracking-[1.5px] text-vv-text">
              <span
                aria-hidden="true"
                className="mr-2 inline-block h-2 w-2 rounded-full bg-vv-ok shadow-[0_0_8px_var(--vv-ok)]"
              />
              CONNESSO
            </p>
            <p className="min-w-0 truncate text-sm text-vv-text2">{name}</p>
          </section>
        </>
      ) : phase === "missions" && missions ? (
        <MissionsHome missions={missions} sections={sections} serverNow={serverNow} />
      ) : (
        <>
          <RulesCard sections={sections} accepted collapsible />
          <section className="vv-card flex items-center justify-between gap-3">
            <p className="flex flex-col">
              <span className="vv-label">I TUOI PUNTI</span>
              <span className="font-display text-2xl font-bold text-vv-lilac">
                {typeof myPoints === "number" ? myPoints : 0} PT
              </span>
            </p>
            <Link
              href="/leaderboard"
              className="flex min-h-11 items-center rounded-xl px-2 text-sm text-vv-lilac hover:text-vv-text"
            >
              Classifica ›
            </Link>
          </section>
          {missions && <MissionList data={missions} phase={phase} serverNow={serverNow} />}
        </>
      )}
    </>
  );
}

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-3 px-4 py-2">
      <Suspense fallback={<PageSkeleton variant="home" />}>
        <HomeContent />
      </Suspense>
    </main>
  );
}
