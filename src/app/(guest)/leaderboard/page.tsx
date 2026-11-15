import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/vv/PageSkeleton";
import { AutoRefresh } from "@/components/AutoRefresh";
import { LeaderboardView } from "@/components/LeaderboardView";
import { IconLock } from "@/components/vv/icons";
import type { LeaderboardRow } from "@/lib/leaderboard";
import { loadMissions } from "@/lib/missions/load";
import { countMissionProgress } from "@/lib/missions/progress";
import { signAvatarUrls } from "@/lib/profile/avatars";
import { createClient } from "@/lib/supabase/server";

async function LeaderboardContent() {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (auth.user) {
    const { data: me } = await supabase
      .from("profiles")
      .select("role, is_host, nickname")
      .eq("id", auth.user.id)
      .maybeSingle();
    if (me && !me.is_host && me.role === "access") redirect("/accesso");
    // First access: the nickname setup lives on Home (the layout shows no shell yet).
    if (me && !me.is_host && !me.nickname) redirect("/home");
  }
  const { data, error } = await supabase.rpc("leaderboard");
  const rows = (data ?? []) as LeaderboardRow[];
  const urls = await signAvatarUrls(supabase, rows.map((r) => r.avatar_path));
  const withUrls = rows.map((r) => ({ ...r, avatar_url: r.avatar_path ? (urls.get(r.avatar_path) ?? null) : null }));

  // Locked/unlocked comes from the RPC itself (not the layout header, which client tab switches don't refresh).
  const hidden = !!error?.message.includes("leaderboard_hidden");

  return (
    <>
      <AutoRefresh seconds={30} />
      <h1 className="vv-label">Classifica</h1>
      {hidden && auth.user ? (
        <LockedLeaderboard userId={auth.user.id} />
      ) : error ? (
        <p role="alert" className="vv-card text-vv-ko">
          Non riusciamo a caricare la classifica.
        </p>
      ) : (
        <LeaderboardView rows={withUrls} currentUserId={auth.user?.id} tone="vv" />
      )}
    </>
  );
}

async function LockedLeaderboard({ userId }: { userId: string }) {
  const supabase = await createClient();
  // my_points works even while the leaderboard is hidden.
  const [{ data: myPoints }, missions] = await Promise.all([
    supabase.rpc("my_points"),
    loadMissions(supabase, userId),
  ]);
  const { completed, inReview } = countMissionProgress(missions);
  return (
    <>
      <section className="vv-card px-4 py-[26px] text-center shadow-[0_0_24px_rgb(168_85_247/0.25)]">
        <span className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full border border-vv-violet/50 text-vv-lilac">
          <IconLock size={34} />
        </span>
        <h2 className="mb-1.5 font-display text-xl font-bold tracking-wide text-vv-text">CLASSIFICA BLOCCATA</h2>
        <p className="text-sm text-vv-text2">I risultati verranno svelati alla fine della serata.</p>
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
