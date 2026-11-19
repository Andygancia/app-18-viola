import type { SupabaseClient } from "@supabase/supabase-js";
import { publicName, type LeaderboardRow } from "@/lib/leaderboard";
import { signAvatarUrls } from "@/lib/profile/avatars";
import type { Phase } from "@/lib/types";

export type DashboardData = {
  phase: Phase;
  guests: {
    total: number;
    present: number;
    rulesRead: number;
    recent: { id: string; name: string; avatarUrl: string | null; checkedInAt: string }[];
  };
  review: { proofs: number; contested: number };
  plan: {
    released: number;
    total: number;
    waiting: number;
    next: { title: string; plannedAt: string } | null;
    recentProofs: number;
  };
  top3: { name: string; points: number }[];
  shuttle: {
    trip: "auto" | "none" | "out" | "back";
    returnAt: string | null;
    out: number;
    back: number;
    boarded: number;
  };
  songs: { queued: number; played: number };
};

const head = { count: "exact", head: true } as const;

async function count(q: PromiseLike<{ count: number | null }>): Promise<number> {
  return (await q).count ?? 0;
}

/** Whole minutes from `now` until `iso`, rounded up, never negative. */
export function minutesUntil(iso: string, now: Date): number {
  const ms = new Date(iso).getTime() - now.getTime();
  return ms > 0 ? Math.ceil(ms / 60_000) : 0;
}

export async function loadDashboard(
  supabase: SupabaseClient,
  admin: SupabaseClient,
  now: Date = new Date(),
): Promise<DashboardData> {
  const guests = () => supabase.from("profiles").select("id", head).eq("is_host", false).eq("role", "guest");
  const plan = () => supabase.from("mission_plan").select("id", head);
  const recentSince = new Date(now.getTime() - 15 * 60_000).toISOString();

  const [
    settings, total, present, rulesRead, recent, proofs, contested,
    released, planTotal, waiting, next, recentProofs, board,
    shuttleOut, shuttleBack, boarded, queued, played,
  ] = await Promise.all([
    supabase.from("event_settings").select("phase, shuttle_trip, shuttle_return_at").eq("id", 1).maybeSingle(),
    count(guests()),
    count(guests().not("checked_in_at", "is", null)),
    count(guests().not("rules_accepted_at", "is", null)),
    supabase
      .from("profiles")
      .select("id, display_name, nickname, avatar_path, checked_in_at")
      .eq("is_host", false)
      .eq("role", "guest")
      .not("checked_in_at", "is", null)
      .order("checked_in_at", { ascending: false })
      .limit(5),
    count(supabase.from("submissions").select("id", head).eq("status", "pending").not("assignment_id", "is", null)),
    count(admin.from("malus_reports").select("id", head).eq("status", "contested")),
    count(plan().eq("status", "released")),
    count(plan().neq("status", "cancelled")),
    count(plan().eq("status", "waiting")),
    supabase
      .from("mission_plan")
      .select("planned_at, missions(title)")
      .eq("status", "planned")
      .gt("planned_at", now.toISOString())
      .order("planned_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    count(supabase.from("submissions").select("id", head).gt("created_at", recentSince)),
    supabase.rpc("leaderboard"),
    count(guests().eq("shuttle_out", true)),
    count(guests().eq("shuttle_back", true)),
    count(guests().not("back_boarded_at", "is", null)),
    count(supabase.from("song_requests").select("id", head).eq("played", false)),
    count(supabase.from("song_requests").select("id", head).eq("played", true)),
  ]);

  const recentRows = recent.data ?? [];
  const urls = await signAvatarUrls(supabase, recentRows.map((r) => r.avatar_path as string | null));
  const nextRow = next.data as { planned_at: string; missions: { title: string } | { title: string }[] | null } | null;
  const mission = Array.isArray(nextRow?.missions) ? nextRow.missions[0] : nextRow?.missions;
  const s = settings.data;

  return {
    phase: (s?.phase ?? "arrival") as Phase,
    guests: {
      total,
      present,
      rulesRead,
      recent: recentRows.map((r) => ({
        id: r.id as string,
        name: publicName({ display_name: r.display_name as string, nickname: r.nickname as string | null }),
        avatarUrl: r.avatar_path ? (urls.get(r.avatar_path as string) ?? null) : null,
        checkedInAt: r.checked_in_at as string,
      })),
    },
    review: { proofs, contested },
    plan: {
      released,
      total: planTotal,
      waiting,
      next: nextRow ? { title: mission?.title ?? "Missione", plannedAt: nextRow.planned_at } : null,
      recentProofs,
    },
    top3: ((board.data ?? []) as LeaderboardRow[])
      .slice(0, 3)
      .map((r) => ({ name: publicName(r), points: r.points })),
    shuttle: {
      trip: (s?.shuttle_trip ?? "auto") as DashboardData["shuttle"]["trip"],
      returnAt: (s?.shuttle_return_at as string | null) ?? null,
      out: shuttleOut,
      back: shuttleBack,
      boarded,
    },
    songs: { queued, played },
  };
}
