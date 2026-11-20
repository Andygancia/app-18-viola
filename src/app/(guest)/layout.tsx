import { signedAvatarUrls } from "@/lib/profile/signed-avatar";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { NotificationListener } from "@/components/guest/NotificationListener";
import { PhaseListener } from "@/components/guest/PhaseListener";
import { GuestHeader } from "@/components/vv/GuestHeader";
import { MissionAlarm } from "@/components/vv/MissionAlarm";
import { PageSkeleton } from "@/components/vv/PageSkeleton";
import { SwipeTabs } from "@/components/vv/SwipeTabs";
import { TutorialFlow } from "@/components/tutorial/TutorialFlow";
import { TabBar } from "@/components/vv/TabBar";
import { VoteOverlay } from "@/components/vv/VoteOverlay";
import { VvBodyTheme } from "@/components/vv/VvBodyTheme";
import { isPasskeyConfigured } from "@/lib/auth/passkey";
import { isLeaderboardLocked } from "@/lib/live-settings";
import { flattenMissions } from "@/lib/missions/active";
import { TUTORIAL_OPEN_COOKIE } from "@/lib/tutorial/latch";
import { loadTutorialData } from "@/lib/tutorial/load";
import {
  getAuthUser,
  getEventSettings,
  getMyMissions,
  getMyPoints,
  getMyProfile,
  getSupabase,
} from "@/lib/guest/request-data";
import type { Phase } from "@/lib/types";

/**
 * Shared shell of the guest pages: header, bottom tab bar and settings sheet.
 * Guests who have not finished the first-access tutorial get the tutorial instead.
 */
async function Shell({ children }: { children: ReactNode }) {
  await connection();
  const supabase = await getSupabase();
  // Independent reads start together (Promise.resolve runs the lazy query builders now).
  // Auth, profile, settings and missions are shared with the page through React cache.
  const passkeysP = Promise.resolve(supabase.from("passkeys").select("id", { count: "exact", head: true }));
  const notifP = Promise.resolve(
    supabase
      .from("notifications")
      .select("id, title, body, created_at, read_at")
      .order("created_at", { ascending: false })
      .limit(20),
  );
  // Malus pop-ups missed while the app was closed. A query of its own: a malus can fall outside
  // the bell's latest 20.
  const malusNotifP = Promise.resolve(
    supabase
      .from("notifications")
      .select("id, kind, body, created_at")
      .eq("kind", "malus")
      .order("created_at", { ascending: false })
      .limit(20),
  );
  const [user, settings] = await Promise.all([getAuthUser(), getEventSettings()]);
  // The pages show their own "profile not found" message.
  if (!user) return children;

  const settingsPhase = settings?.phase;
  // Points appear in the header once missions start; my_points works while the leaderboard is hidden.
  const pointsP = settings && settingsPhase !== "arrival" ? getMyPoints() : Promise.resolve(null);
  // The mission alarm (missions phase only). Started before the profile arrives to save a round
  // trip; it is used only for guests who finished the first access.
  const missionsP = settingsPhase === "missions" ? getMyMissions() : Promise.resolve(null);
  const profile = await getMyProfile();
  if (!profile || !settings) return children;
  const isHost = !!profile.is_host;
  // Access users only ever see the entry QR.
  if (!isHost && profile.role === "access") redirect("/accesso");
  // First access (until the tutorial is marked done, and then until its "Inizia" drops the latch
  // cookie): the tutorial alone, full screen, whatever guest page was opened. No header, tabs,
  // listeners or mission alarm. "Inizia" leads to /home.
  const tutorialOpen = (await cookies()).has(TUTORIAL_OPEN_COOKIE);
  if (!isHost && (profile.tutorial_done_at === null || tutorialOpen)) {
    const [avatarUrl, data, passkeysRes] = await Promise.all([
      profile.avatar_path
        ? signedAvatarUrls(supabase, [profile.avatar_path]).then((m) => m.get(profile.avatar_path!) ?? null)
        : Promise.resolve(null),
      loadTutorialData(supabase),
      passkeysP,
    ]);
    return (
      <TutorialFlow
        path="guest"
        mode="first"
        data={data}
        profile={{ nickname: profile.nickname, avatarUrl }}
        push={{ passkeyConfigured: isPasskeyConfigured(), hasPasskey: (passkeysRes.count ?? 0) > 0 }}
        exitHref="/home"
      />
    );
  }

  const phase = settings.phase as Phase;
  const leaderboardLocked = isLeaderboardLocked(settings);
  const [avatarUrl, points, missionData, passkeysRes, notifRes, malusNotifRes] = await Promise.all([
    profile.avatar_path
      ? signedAvatarUrls(supabase, [profile.avatar_path]).then((m) => m.get(profile.avatar_path!) ?? null)
      : Promise.resolve(null),
    pointsP,
    missionsP,
    passkeysP,
    notifP,
    malusNotifP,
  ]);
  const missions = profile.nickname && profile.role !== "access" ? missionData : null;

  return (
    <>
      <PhaseListener initialPhase={phase} initialLeaderboardVisible={!leaderboardLocked} />
      <NotificationListener initialNotifications={malusNotifRes.data ?? []} />
      <GuestHeader
        nickname={profile.nickname}
        displayName={profile.display_name}
        avatarUrl={avatarUrl}
        points={points}
        notifications={notifRes.data ?? []}
        isHost={isHost}
        passkeyConfigured={isPasskeyConfigured()}
        hasPasskey={(passkeysRes.count ?? 0) > 0}
      />
      {/* Clears the fixed tab bar (64 px) plus the phone's home-indicator area. */}
      <SwipeTabs leaderboardLocked={leaderboardLocked}>
        <div className="flex flex-1 flex-col pb-[calc(80px+env(safe-area-inset-bottom))]">{children}</div>
      </SwipeTabs>
      <TabBar leaderboardLocked={leaderboardLocked} />
      {/* Not tied to the phase: a vote opened just before the missions end stays open until it closes. */}
      <VoteOverlay serverNow={new Date().toISOString()} />
      {missions && (
        <MissionAlarm
          missions={flattenMissions(missions)}
          serverNow={new Date().toISOString()}
          teamName={missions.teamName}
        />
      )}
    </>
  );
}

export default function GuestLayout({ children }: { children: ReactNode }) {
  return (
    <div className="vv-theme flex min-h-dvh flex-1 flex-col">
      <VvBodyTheme />
      <Suspense
        fallback={
          <div className="mx-auto flex w-full max-w-sm flex-1 flex-col px-4">
            <PageSkeleton variant="home" />
          </div>
        }
      >
        <Shell>{children}</Shell>
      </Suspense>
    </div>
  );
}
