import "server-only";
import { cacheLife } from "next/cache";
import { cache } from "react";
import type { LeaderboardRow } from "@/lib/leaderboard";
import { guestLabel } from "@/lib/profile/label";
import { signedAvatarUrls } from "@/lib/profile/signed-avatar";
import {
  listMalusTypesCore,
  myMalusCore,
  myMalusPenaltiesCore,
  type MalusType,
  type MyMalusPenaltyRow,
  type MyMalusRow,
} from "@/lib/malus/manage";
import { loadMissions, type MissionData } from "@/lib/missions/load";
import { signAvatarUrls } from "@/lib/profile/avatars";
import { createClient } from "@/lib/supabase/server";
import type { Phase } from "@/lib/types";

/**
 * Guest data shared by the (guest) layout and its pages.
 *
 * Every reader is a `"use cache: private"` function: it reads the session cookies itself, is never
 * stored in a server cache (in production it is only shared within one request), and its result
 * may be kept by THIS browser's router for `stale` seconds. That is what lets the tab bar's
 * `<Link prefetch>` carry each tab's data, so a tab switch renders without a round trip.
 *
 * Freshness:
 * - `stale: 60` caps how old a tab shown from the browser cache can be (spec: about 60 s). It must
 *   stay >= 30 s or per-link prefetches drop the data (see the `use cache: private` docs).
 * - `router.refresh()` (realtime listeners, AutoRefresh, visibility) invalidates the WHOLE client
 *   segment cache, not just the current route, re-renders the current route on the server (where
 *   these functions run again, since nothing is stored there) and re-prefetches the visible tab
 *   links. Server Actions that revalidate or change cookies (login, logout) clear it too.
 *
 * The outer React `cache()` keeps the layout and the page of one render on a single call.
 * Results must be serializable: no Supabase client crosses these boundaries.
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

/** The Supabase server client of this request (bound to its cookies). Not cached across requests. */
export const getSupabase = cache(createClient);

async function loadAuthUser() {
  "use cache: private";
  cacheLife({ stale: 60 });
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return data.user;
}

/** The signed-in user (verified with the auth server), or null. */
export const getAuthUser = cache(loadAuthUser);

async function loadMyProfile(): Promise<MyProfile | null> {
  "use cache: private";
  cacheLife({ stale: 60 });
  const user = await getAuthUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("display_name, nickname, avatar_path, role, is_host, rules_accepted_at")
    .eq("id", user.id)
    .maybeSingle();
  return (data as MyProfile | null) ?? null;
}

/** The caller's own profile row (the columns the layout and pages need), or null. */
export const getMyProfile = cache(loadMyProfile);

async function loadEventSettings(): Promise<EventSettings | null> {
  "use cache: private";
  cacheLife({ stale: 60 });
  const supabase = await createClient();
  const { data } = await supabase
    .from("event_settings")
    .select("phase, leaderboard_visible, max_songs_per_guest")
    .eq("id", 1)
    .maybeSingle();
  return (data as EventSettings | null) ?? null;
}

/** The event settings row (phase, leaderboard visibility, song limit), or null. Needs no user. */
export const getEventSettings = cache(loadEventSettings);

async function loadMyMissions(): Promise<MissionData | null> {
  "use cache: private";
  cacheLife({ stale: 60 });
  const user = await getAuthUser();
  if (!user) return null;
  return loadMissions(await createClient(), user.id);
}

/**
 * The caller's missions (loadMissions); null when nobody is signed in.
 * Only meaningful in the missions and finished phases: callers check the phase first.
 */
export const getMyMissions = cache(loadMyMissions);

async function loadMyPoints(): Promise<number> {
  "use cache: private";
  cacheLife({ stale: 60 });
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_points");
  return typeof data === "number" ? data : 0;
}

/** The caller's points (my_points works while the leaderboard is hidden); 0 when unavailable. */
export const getMyPoints = cache(loadMyPoints);

export type InfoSectionRow = { id: number; title: string | null; body: string | null; is_rule: boolean };

async function loadInfoSections(): Promise<InfoSectionRow[]> {
  "use cache: private";
  cacheLife({ stale: 60 });
  const supabase = await createClient();
  const { data } = await supabase.from("info_sections").select("id, title, body, is_rule").order("position");
  return (data as InfoSectionRow[] | null) ?? [];
}

/** Rules and info sections, in order (Home). */
export const getInfoSections = cache(loadInfoSections);

export type SongRow = { id: number; title: string; artist: string | null };

async function loadMySongs(): Promise<SongRow[]> {
  "use cache: private";
  cacheLife({ stale: 60 });
  const supabase = await createClient();
  // RLS (song_requests_own_select) returns only the caller's own requests.
  const { data } = await supabase.from("song_requests").select("id, title, artist").order("created_at");
  return (data as SongRow[] | null) ?? [];
}

/** The caller's song requests, oldest first (Home). */
export const getMySongs = cache(loadMySongs);

export type LeaderboardData = {
  /** Ranking rows with signed avatar URLs. */
  rows: LeaderboardRow[];
  /** The host hides the ranking (the RPC refuses with `leaderboard_hidden`). */
  hidden: boolean;
  /** Any other RPC failure. */
  failed: boolean;
};

async function loadLeaderboard(): Promise<LeaderboardData> {
  "use cache: private";
  cacheLife({ stale: 60 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("leaderboard");
  const rows = (data ?? []) as LeaderboardRow[];
  const urls = await signAvatarUrls(supabase, rows.map((r) => r.avatar_path));
  return {
    rows: rows.map((r) => ({ ...r, avatar_url: r.avatar_path ? (urls.get(r.avatar_path) ?? null) : null })),
    hidden: !!error?.message.includes("leaderboard_hidden"),
    failed: !!error,
  };
}

/** The ranking as the caller may see it (Classifica). */
export const getLeaderboard = cache(loadLeaderboard);

async function loadServerNow(): Promise<string> {
  "use cache: private";
  cacheLife({ stale: 60 });
  return new Date().toISOString();
}

/**
 * Server time of this render, cached with the page data it goes with. A tab shown from the
 * browser cache carries an older value; `useServerNow` keeps the freshest clock offset it has seen,
 * so countdowns stay right.
 */
export const getServerNow = cache(loadServerNow);

async function loadMalusTypes(): Promise<MalusType[]> {
  "use cache: private";
  cacheLife({ stale: 60 });
  try {
    return await listMalusTypesCore(await createClient());
  } catch {
    return [];
  }
}

/** The malus catalog, ordered (Home rules, Malus tab). */
export const getMalusTypes = cache(loadMalusTypes);

export type MalusTargetRow = { id: string; label: string; avatarUrl: string | null };

async function loadMalusTargets(): Promise<MalusTargetRow[]> {
  "use cache: private";
  cacheLife({ stale: 60 });
  const user = await getAuthUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, display_name, nickname, avatar_path")
    .eq("role", "guest")
    .eq("is_host", false)
    .is("disabled_at", null)
    .neq("id", user.id)
    .order("display_name");
  const guests = (data ?? []) as {
    id: string;
    display_name: string;
    nickname: string | null;
    avatar_path: string | null;
  }[];
  const urls = await signedAvatarUrls(
    supabase,
    guests.flatMap((g) => (g.avatar_path ? [g.avatar_path] : [])),
  );
  return guests.map((g) => ({
    id: g.id,
    label: guestLabel(g.display_name, g.nickname),
    avatarUrl: g.avatar_path ? (urls.get(g.avatar_path) ?? null) : null,
  }));
}

/** Guests the caller may report (Malus tab). */
export const getMalusTargets = cache(loadMalusTargets);

async function loadMyMalus(): Promise<MyMalusRow[]> {
  "use cache: private";
  cacheLife({ stale: 60 });
  return myMalusCore(await createClient());
}

/** The caller's own malus, newest first (Malus tab). */
export const getMyMalus = cache(loadMyMalus);

async function loadMyMalusPenalties(): Promise<MyMalusPenaltyRow[]> {
  "use cache: private";
  cacheLife({ stale: 60 });
  return myMalusPenaltiesCore(await createClient());
}

/** The caller's own penalties, newest first (Malus tab). */
export const getMyMalusPenalties = cache(loadMyMalusPenalties);
