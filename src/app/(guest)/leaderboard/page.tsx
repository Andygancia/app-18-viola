import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/vv/PageSkeleton";
import { AutoRefresh } from "@/components/AutoRefresh";
import { IconLock } from "@/components/vv/icons";
import { LeaderboardReveal } from "@/components/vv/LeaderboardReveal";
import { Podium } from "@/components/vv/Podium";
import type { LeaderboardRow } from "@/lib/leaderboard";
import type { MissionData } from "@/lib/missions/load";
import { countMissionProgress } from "@/lib/missions/progress";
import { signAvatarUrls } from "@/lib/profile/avatars";
import {
  getAuthUser,
  getEventSettings,
  getMyMissions,
  getMyPoints,
  getMyProfile,
  getSupabase,
} from "@/lib/guest/request-data";

const EMPTY_MISSIONS: MissionData = { individual: [], specific: [], group: [], teammates: [], teamName: null };

async function LeaderboardContent() {
  await connection();
  const supabase = await getSupabase();
  // The ranking needs no user id: it loads with the auth check.
  const [user, { data, error }] = await Promise.all([getAuthUser(), supabase.rpc("leaderboard")]);
  const rows = (data ?? []) as LeaderboardRow[];
  // Locked/unlocked comes from the RPC itself (not the layout header, which client tab switches don't refresh).
  const hidden = !!error?.message.includes("leaderboard_hidden");
  // Locked view data starts now (shared with the layout through React cache); used after the guards.
  if (hidden && user) {
    void getMyPoints();
    void getMyMissions();
  }
  const [me, urls, settings] = await Promise.all([
    user ? getMyProfile() : Promise.resolve(null),
    signAvatarUrls(supabase, rows.map((r) => r.avatar_path)),
    getEventSettings(),
  ]);
  if (me && !me.is_host && me.role === "access") redirect("/accesso");
  // First access: the nickname setup lives on Home (the layout shows no shell yet).
  if (me && !me.is_host && !me.nickname) redirect("/home");
  const withUrls = rows.map((r) => ({ ...r, avatar_url: r.avatar_path ? (urls.get(r.avatar_path) ?? null) : null }));

  return (
    <>
      <AutoRefresh seconds={30} />
      <h1 className="vv-label">{settings?.phase === "finished" ? "CLASSIFICA FINALE" : "CLASSIFICA"}</h1>
      {hidden && user ? (
        <LockedLeaderboard finished={settings?.phase === "finished"} />
      ) : error ? (
        <p role="alert" className="vv-card text-vv-ko">
          Non riusciamo a caricare la classifica.
        </p>
      ) : withUrls.length === 0 ? (
        // No intro without a podium: it shows once players are in the ranking.
        <p className="text-vv-text2">Nessun invitato in classifica.</p>
      ) : (
        <LeaderboardReveal>
          <Podium rows={withUrls} currentUserId={user?.id} animate />
        </LeaderboardReveal>
      )}
    </>
  );
}

async function LockedLeaderboard({ finished }: { finished: boolean }) {
  // my_points works even while the leaderboard is hidden.
  const [myPoints, missions] = await Promise.all([getMyPoints(), getMyMissions()]);
  const { completed, inReview } = countMissionProgress(missions ?? EMPTY_MISSIONS);
  return (
    <>
      <section className="vv-card px-4 py-[26px] text-center shadow-[0_0_24px_rgb(168_85_247/0.25)]">
        <span className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full border border-vv-violet/50 text-vv-lilac">
          <IconLock size={34} />
        </span>
        <h2 className="mb-1.5 font-display text-xl font-bold tracking-wide text-vv-text">CLASSIFICA BLOCCATA</h2>
        <p className="text-sm text-vv-text2">{finished ? "I risultati verranno svelati a breve." : "I risultati verranno svelati alla fine della serata."}</p>
      </section>
      <section className="vv-card flex flex-col gap-2">
        <p className="flex items-center justify-between">
          <span className="vv-label">I TUOI PUNTI</span>
          <span className="font-display text-2xl font-bold text-vv-lilac">
            {typeof myPoints === "number" ? myPoints : 0} PT
          </span>
        </p>
        <p className="flex items-center justify-between text-sm">
          <span>Completate</span>
          <span className="font-display font-bold text-vv-ok">{completed}</span>
        </p>
        <p className="flex items-center justify-between text-sm">
          <span>In revisione</span>
          <span className="font-display font-bold text-vv-warn">{inReview}</span>
        </p>
      </section>
    </>
  );
}

export default function LeaderboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-3 px-4 py-2">
      <Suspense fallback={<PageSkeleton variant="leaderboard" />}>
        <LeaderboardContent />
      </Suspense>
    </main>
  );
}
