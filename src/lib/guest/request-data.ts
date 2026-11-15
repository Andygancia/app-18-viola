import "server-only";
import { cache } from "react";
import { loadMissions, type MissionData } from "@/lib/missions/load";
import { createClient } from "@/lib/supabase/server";
import type { Phase } from "@/lib/types";

/**
 * Per-request guest data shared by the (guest) layout and its pages.
 *
 * Every helper is wrapped in React `cache()`, which memoizes for ONE server render only: the
 * layout and the page of the same request share one query, and nothing survives into the next
 * request or reaches another user. Never put "use cache" on these: they read cookies and auth.
 */

export type MyProfile = {
  display_name: string;
  nickname: string | null;
  avatar_path: string | null;
  role: string | null;
  is_host: boolean | null;
  rules_accepted_at: string | null;
};

export type EventSettings = {
  phase: Phase;
  leaderboard_visible: boolean | null;
  max_songs_per_guest: number;
};

/** The Supabase server client of this request (bound to its cookies). */
export const getSupabase = cache(createClient);

/** The signed-in user (verified with the auth server), or null. */
export const getAuthUser = cache(async () => {
  const supabase = await getSupabase();
  const { data } = await supabase.auth.getUser();
  return data.user;
});

/** The caller's own profile row (the columns the layout and pages need), or null. */
export const getMyProfile = cache(async (): Promise<MyProfile | null> => {
  const user = await getAuthUser();
  if (!user) return null;
  const supabase = await getSupabase();
  const { data } = await supabase
    .from("profiles")
    .select("display_name, nickname, avatar_path, role, is_host, rules_accepted_at")
    .eq("id", user.id)
    .maybeSingle();
  return (data as MyProfile | null) ?? null;
});

/** The event settings row (phase, leaderboard visibility, song limit), or null. Needs no user. */
export const getEventSettings = cache(async (): Promise<EventSettings | null> => {
  const supabase = await getSupabase();
  const { data } = await supabase
    .from("event_settings")
    .select("phase, leaderboard_visible, max_songs_per_guest")
    .eq("id", 1)
    .maybeSingle();
  return (data as EventSettings | null) ?? null;
});

/**
 * The caller's missions (loadMissions); null when nobody is signed in.
 * Only meaningful in the missions and finished phases: callers check the phase first.
 */
export const getMyMissions = cache(async (): Promise<MissionData | null> => {
  const user = await getAuthUser();
  if (!user) return null;
  return loadMissions(await getSupabase(), user.id);
});

/** The caller's points (my_points works while the leaderboard is hidden); 0 when unavailable. */
export const getMyPoints = cache(async (): Promise<number> => {
  const supabase = await getSupabase();
  const { data } = await supabase.rpc("my_points");
  return typeof data === "number" ? data : 0;
});
