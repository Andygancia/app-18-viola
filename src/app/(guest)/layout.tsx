import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { NotificationListener } from "@/components/guest/NotificationListener";
import { PhaseListener } from "@/components/guest/PhaseListener";
import { GuestHeader } from "@/components/vv/GuestHeader";
import { MissionAlarm } from "@/components/vv/MissionAlarm";
import { TabBar } from "@/components/vv/TabBar";
import { VvBodyTheme } from "@/components/vv/VvBodyTheme";
import { isPasskeyConfigured } from "@/lib/auth/passkey";
import { isLeaderboardLocked } from "@/lib/live-settings";
import { flattenMissions } from "@/lib/missions/active";
import { loadMissions } from "@/lib/missions/load";
import { createClient } from "@/lib/supabase/server";
import type { Phase } from "@/lib/types";

/**
 * Shared shell of the guest pages: header, bottom tab bar and settings sheet.
 * Guests without a nickname (first access) get the page alone, so Home can show the setup.
 */
async function Shell({ children }: { children: ReactNode }) {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  // The pages show their own "profile not found" message.
  if (!auth.user) return children;

  const [profileRes, settingsRes, passkeysRes, notifRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name, nickname, avatar_path, role, is_host")
      .eq("id", auth.user.id)
      .maybeSingle(),
    supabase.from("event_settings").select("phase, leaderboard_visible").eq("id", 1).maybeSingle(),
    supabase.from("passkeys").select("id", { count: "exact", head: true }),
    supabase
      .from("notifications")
      .select("id, title, body, created_at, read_at")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const profile = profileRes.data;
  const settings = settingsRes.data;
  if (!profile || !settings) return children;
  const isHost = !!profile.is_host;
  // Access users only ever see the entry QR.
  if (!isHost && profile.role === "access") redirect("/accesso");
  if (!isHost && !profile.nickname) return children;

  const phase = settings.phase as Phase;
  const leaderboardLocked = isLeaderboardLocked(settings);
  const [avatarUrl, points, missions] = await Promise.all([
    profile.avatar_path
      ? supabase.storage
          .from("avatars")
          .createSignedUrl(profile.avatar_path, 3600)
          .then((r) => r.data?.signedUrl ?? null)
      : Promise.resolve(null),
    // Points appear in the header once missions start; my_points works while the leaderboard is hidden.
    phase === "arrival"
      ? Promise.resolve(null)
      : supabase.rpc("my_points").then((r) => (typeof r.data === "number" ? r.data : 0)),
    // The mission alarm: only during missions, only for guests who finished the first access.
    phase === "missions" && profile.nickname && profile.role !== "access"
      ? loadMissions(supabase, auth.user.id)
      : Promise.resolve(null),
  ]);

  return (
    <>
      <PhaseListener initialPhase={phase} initialLeaderboardVisible={!leaderboardLocked} />
      <NotificationListener />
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
      <div className="flex flex-1 flex-col pb-[calc(80px+env(safe-area-inset-bottom))]">{children}</div>
      <TabBar leaderboardLocked={leaderboardLocked} />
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
          <p role="status" className="vv-label mx-auto w-full max-w-sm px-4 py-8">
            Caricamento...
          </p>
        }
      >
        <Shell>{children}</Shell>
      </Suspense>
    </div>
  );
}
