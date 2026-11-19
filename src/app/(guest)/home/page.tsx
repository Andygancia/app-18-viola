import { signedAvatarUrls } from "@/lib/profile/signed-avatar";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/vv/PageSkeleton";
import {
  getAuthUser,
  getEventSettings,
  getInfoSections,
  getMalusTypes,
  getMyMissions,
  getMyPoints,
  getMyProfile,
  getMySongs,
  getServerNow,
  getSupabase,
} from "@/lib/guest/request-data";
import { FinalScreen } from "@/components/vv/FinalScreen";
import { countMissionProgress } from "@/lib/missions/progress";
import type { MalusType } from "@/lib/malus/manage";
import type { MissionData } from "@/lib/missions/load";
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
  malusTypes,
  serverNow,
}: {
  missions: MissionData;
  sections: InfoSection[];
  malusTypes: MalusType[];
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
      <RulesCard sections={sections} accepted collapsible malusTypes={malusTypes} />
    </>
  );
}

async function HomeContent() {
  // Every read is a private cache (request-data.ts), so the tab bar's prefetch carries this page.
  // Reads that need no user id start with the auth check; the layout shares auth and settings.
  const sectionsP = getInfoSections();
  const songsP = getMySongs();
  const malusP = getMalusTypes();
  const [user, settings] = await Promise.all([getAuthUser(), getEventSettings()]);
  if (!user) return <ProfileError />;

  const settingsPhase = settings?.phase;
  // Missions and points depend only on the phase: they load alongside the profile and are
  // used only once the guards below pass.
  const missionsP = settings && settingsPhase !== "arrival" ? getMyMissions() : Promise.resolve(null);
  // my_points works even while the leaderboard is hidden. During missions the header shows them.
  const pointsP = settingsPhase === "finished" ? getMyPoints() : Promise.resolve(null);
  const profile = await getMyProfile();
  const isHost = !!profile?.is_host;
  if (!profile || !settings) return <ProfileError />;
  // Access users only ever see the entry QR.
  if (!isHost && profile.role === "access") redirect("/accesso");

  // Fallback: the first-access tutorial (layout gate) sets the nickname, so a guest who finished
  // it without one (data edited by hand) picks it here before anything else.
  if (!isHost && !profile.nickname) {
    // Memoized signed URL; this branch is rare, so it is not worth prefetching.
    const supabase = await getSupabase();
    const avatarUrl = profile.avatar_path
      ? ((await signedAvatarUrls(supabase, [profile.avatar_path])).get(profile.avatar_path) ?? null)
      : null;
    return <ProfileSetup mode="setup" initialNickname={null} avatarUrl={avatarUrl} />;
  }

  const phase = settings.phase;
  const [sections, songs, malusTypes, missions, myPoints, serverNow] = await Promise.all([
    sectionsP,
    songsP,
    malusP,
    missionsP,
    pointsP,
    getServerNow(),
  ]);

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
          <RulesCard sections={sections} accepted={!!profile.rules_accepted_at} malusTypes={malusTypes} />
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
      ) : phase === "missions" ? (
        missions ? <MissionsHome missions={missions} sections={sections} malusTypes={malusTypes} serverNow={serverNow} /> : <ProfileError />
      ) : phase === "finished" ? (
        <FinalScreen
          points={typeof myPoints === "number" ? myPoints : 0}
          completed={missions ? countMissionProgress(missions).completed : 0}
          leaderboardVisible={!!settings.leaderboard_visible}
        />
      ) : null}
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
