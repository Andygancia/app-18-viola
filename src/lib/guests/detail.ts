import type { SupabaseClient } from "@supabase/supabase-js";
import { effectiveTrip, type ShuttleMode, type ShuttleTrip } from "@/lib/access/shuttle";
import { listMalusReportsCore, malusTotalsCore, type MalusPenaltyReason, type MalusReportRow } from "@/lib/malus/manage";
import { publicName } from "@/lib/leaderboard";
import { resolveMissionCommands, teamLabel } from "@/lib/missions/commands";
import { loadMissions, type MissionData } from "@/lib/missions/load";
import type { MissionStatus } from "@/lib/missions/status";
import { loginLockStates } from "@/lib/auth/unlock";
import { guestLabel } from "@/lib/profile/label";
import { signedAvatarUrls } from "@/lib/profile/signed-avatar";
import type { Phase } from "@/lib/types";

export type MissionStatusLabel = "Da fare" | "In attesa" | "Approvata" | "Rifiutata" | "Scaduta";

const STATUS_LABELS: Record<MissionStatus, MissionStatusLabel> = {
  todo: "Da fare",
  pending: "In attesa",
  voting: "In attesa",
  approved: "Approvata",
  rejected: "Rifiutata",
};

/** Italian label of a mission status. "Scaduta" is for a todo mission past its deadline (see missionCardLabel). */
export function missionStatusLabel(status: MissionStatus): MissionStatusLabel {
  return STATUS_LABELS[status];
}

/** Label of a card: an unsent mission whose deadline has passed reads "Scaduta". */
export function missionCardLabel(card: { status: MissionStatus; expiresAt: string | null }, now: Date): MissionStatusLabel {
  if (card.status === "todo" && card.expiresAt !== null && new Date(card.expiresAt).getTime() <= now.getTime()) {
    return "Scaduta";
  }
  return missionStatusLabel(card.status);
}

/**
 * What the host guest page shows next to a mission card with a pending proof:
 * - "review": plain Approva/Rifiuta
 * - "duel_vote": a tied duel vote, which only Revisione may settle (decide_duel_vote)
 * - null: no pending proof
 */
export function missionReviewAction(
  m: { kind: "individual" | "specific" | "group" | "duel"; vote: boolean },
  pendingSubmissionId: string | undefined,
): "review" | "duel_vote" | null {
  if (!pendingSubmissionId) return null;
  return m.kind === "duel" && m.vote ? "duel_vote" : "review";
}

/** Mission points = total - bonus + malus (malus is positive and already deducted from total); never negative. */
export function pointsBreakdown(
  total: number,
  bonus: number,
  malus: number,
): { total: number; missions: number; bonus: number; malus: number } {
  return { total, missions: Math.max(0, total - bonus + malus), bonus, malus };
}

/**
 * Everything the host guest-detail page shows.
 * - profile fields: id, displayName, nickname, label (guestLabel), loginName, avatarUrl (signed, or null), pin (or null)
 * - checkedInAt: arrival time or null; rulesAcceptedAt; disabled (disabled_at set)
 * - loginLock: state of the PIN lockout (login_attempts)
 * - faceId: has at least one passkey; pushEnabled: has at least one push subscription
 * - points: total and rank from the leaderboard RPC (rank is 1-based, null when not listed);
 *   missions = total - bonus + malus; bonus = sum of bonus_points; malus = received + penalties (positive)
 * - malus: reports against this guest (listMalusReportsCore order)
 * - malusPenalties: this guest's penalties (false report / rejected contest) with the report title, newest first
 * - bonuses: the guest's bonus rows, newest first
 * - team: the guest's group with teammates' labels, or null
 * - groups: every team, for the move select
 * - phase: event phase; missions: the guest's own missions (loadMissions)
 * - photos: own submissions with a photo, newest first, signed URLs (null if signing failed)
 * - shuttle: out/back flags, boarded (back boarded), trip = effective trip right now
 * - songs: the guest's requests, newest first
 */
export type GuestDetail = {
  id: string;
  displayName: string;
  nickname: string | null;
  label: string;
  loginName: string;
  avatarUrl: string | null;
  pin: string | null;
  checkedInAt: string | null;
  rulesAcceptedAt: string | null;
  disabled: boolean;
  faceId: boolean;
  pushEnabled: boolean;
  /** PIN lock: "locked" = timed, "blocked" = permanent until the host unlocks. */
  loginLock: "open" | "locked" | "blocked";
  points: { total: number; missions: number; bonus: number; malus: number; rank: number | null };
  bonuses: { id: number; points: number; created_at: string; kind: "bonus" | "balance" }[];
  malus: MalusReportRow[];
  malusPenalties: { id: number; points: number; reason: MalusPenaltyReason; title: string; created_at: string }[];
  team: { id: number; name: string; teammates: string[] } | null;
  groups: { id: number; name: string }[];
  phase: Phase;
  missions: MissionData;
  /** Newest pending submission id per assignment shown in `missions` (any submitter: team proofs count for the team). */
  pendingSubmissionByAssignment: Record<number, string>;
  photos: {
    submissionId: string;
    url: string | null;
    status: "pending" | "approved" | "rejected";
    created_at: string;
    missionTitle: string;
  }[];
  shuttle: { out: boolean; back: boolean; boarded: boolean; trip: ShuttleTrip };
  songs: { id: number; title: string; artist: string; played: boolean }[];
};

type PersonName = { display_name: string; nickname: string | null };

function one<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

function ok<T>(res: { data: T | null; error: { message: string } | null }): T | null {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

/** Null for unknown ids and for hosts or access users. `admin` reads private tables; `hostClient` calls the leaderboard. */
export async function loadGuestDetail(
  admin: SupabaseClient,
  hostClient: SupabaseClient,
  userId: string,
): Promise<GuestDetail | null> {
  type ProfileRow = {
    id: string;
    display_name: string;
    nickname: string | null;
    avatar_path: string | null;
    login_name: string;
    checked_in_at: string | null;
    rules_accepted_at: string | null;
    is_host: boolean;
    role: string;
    disabled_at: string | null;
    shuttle_out: boolean;
    shuttle_back: boolean;
    back_boarded_at: string | null;
  };
  const profile = ok<ProfileRow>(
    await admin
      .from("profiles")
      .select(
        "id, display_name, nickname, avatar_path, login_name, checked_in_at, rules_accepted_at, is_host, role, disabled_at, shuttle_out, shuttle_back, back_boarded_at",
      )
      .eq("id", userId)
      .maybeSingle(),
  );
  if (!profile || profile.is_host || profile.role !== "guest") return null;

  const [pin, passkeys, pushes, bonusRows, member, allGroups, settings, songs, subs, board, missions, malusTotals, malusReports, penaltyRows] = await Promise.all([
    admin.from("guest_pins").select("pin").eq("user_id", userId).maybeSingle(),
    admin.from("passkeys").select("id", { count: "exact", head: true }).eq("user_id", userId),
    admin.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("user_id", userId),
    admin.from("bonus_points").select("id, points, created_at, kind").eq("user_id", userId).order("created_at", { ascending: false }).order("id", { ascending: false }),
    admin.from("group_members").select("group_id").eq("user_id", userId).maybeSingle(),
    admin.from("groups").select("id, name").order("id"),
    admin.from("event_settings").select("phase, shuttle_trip, shuttle_return_at").eq("id", 1).single(),
    admin.from("song_requests").select("id, title, artist, played").eq("user_id", userId).order("created_at", { ascending: false }).order("id", { ascending: false }),
    admin
      .from("submissions")
      .select("id, status, created_at, photo_path, assignments(random_person:profiles!assignments_random_person_id_fkey(display_name, nickname), random_group:groups!assignments_random_group_id_fkey(id, name), missions(title))")
      .eq("submitted_by", userId)
      .not("photo_path", "is", null)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }),
    hostClient.rpc("leaderboard"),
    loadMissions(admin, userId),
    malusTotalsCore(admin, userId),
    listMalusReportsCore(admin, { targetId: userId }),
    admin
      .from("malus_penalties")
      .select("id, points, reason, created_at, malus_reports(title)")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false }),
  ]);

  const malusPenalties = (
    (ok(penaltyRows) ?? []) as unknown as {
      id: number;
      points: number;
      reason: MalusPenaltyReason;
      created_at: string;
      malus_reports: { title: string } | { title: string }[] | null;
    }[]
  ).map((p) => ({
    id: p.id,
    points: p.points,
    reason: p.reason,
    created_at: p.created_at,
    title: one(p.malus_reports)?.title ?? "",
  }));

  const set = ok(settings);
  if (!set) throw new Error("event_settings missing");
  const bonuses = (ok(bonusRows) ?? []) as GuestDetail["bonuses"];
  const bonusSum = bonuses.reduce((a, b) => a + b.points, 0);
  if (board.error) throw new Error(board.error.message);
  const boardRows = (board.data ?? []) as { user_id: string; points: number }[];
  const mine = boardRows.find((r) => r.user_id === userId);
  const total = mine?.points ?? bonusSum;
  const rank = mine ? 1 + boardRows.filter((r) => r.points > mine.points).length : null;

  const groups = ((ok(allGroups) ?? []) as { id: number; name: string | null }[]).map((g) => ({
    id: g.id,
    name: teamLabel(g),
  }));
  const myGroupId = (ok(member) as { group_id: number } | null)?.group_id ?? null;
  let team: GuestDetail["team"] = null;
  const myGroup = groups.find((g) => g.id === myGroupId);
  if (myGroup) {
    const mates = ok(
      await admin.from("group_members").select("user_id, profiles(display_name, nickname)").eq("group_id", myGroup.id).neq("user_id", userId),
    ) as { profiles: { display_name: string; nickname: string | null } | { display_name: string; nickname: string | null }[] | null }[] | null;
    const teammates = (mates ?? [])
      .map((m) => one(m.profiles))
      .filter((p): p is { display_name: string; nickname: string | null } => p !== null)
      .map((p) => guestLabel(p.display_name, p.nickname))
      .sort((a, b) => a.localeCompare(b, "it"));
    team = { id: myGroup.id, name: myGroup.name, teammates };
  }

  type SubAssignment = {
    missions: { title: string | null } | { title: string | null }[] | null;
    random_person: PersonName | PersonName[] | null;
    random_group: { id: number; name: string | null } | { id: number; name: string | null }[] | null;
  };
  const subRows = (ok(subs) ?? []) as {
    id: string;
    status: "pending" | "approved" | "rejected";
    created_at: string | null;
    photo_path: string;
    assignments: SubAssignment | SubAssignment[] | null;
  }[];
  const photoTitle = (a: SubAssignment | null): string => {
    const drawn = one(a?.random_person);
    const drawnGroup = one(a?.random_group);
    return (
      resolveMissionCommands(one(a?.missions)?.title ?? "", {
        person: drawn ? publicName(drawn) : null,
        team: drawnGroup ? teamLabel(drawnGroup) : null,
      }) ?? ""
    );
  };
  const urlByPath = new Map<string, string>();
  if (subRows.length > 0) {
    const { data: signed } = await admin.storage.from("proofs").createSignedUrls(subRows.map((s) => s.photo_path), 3600);
    for (const it of signed ?? []) if (it.path && it.signedUrl) urlByPath.set(it.path, it.signedUrl);
  }
  const photos = subRows.map((s) => ({
    submissionId: s.id,
    url: urlByPath.get(s.photo_path) ?? null,
    status: s.status,
    created_at: s.created_at ?? "",
    missionTitle: photoTitle(one(s.assignments)),
  }));

  const assignmentIds = [...missions.individual, ...missions.specific, ...missions.group, ...missions.duel].map((m) => m.assignmentId);
  const pendingSubmissionByAssignment: Record<number, string> = {};
  if (assignmentIds.length > 0) {
    const pendingRows = (ok(
      await admin
        .from("submissions")
        .select("id, assignment_id")
        .in("assignment_id", assignmentIds)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false }),
    ) ?? []) as { id: string; assignment_id: number }[];
    for (const r of pendingRows) if (!(r.assignment_id in pendingSubmissionByAssignment)) pendingSubmissionByAssignment[r.assignment_id] = r.id;
  }

  const loginLock = (await loginLockStates(admin, [profile.login_name])).get(profile.login_name) ?? "open";

  const avatarPath = profile.avatar_path as string | null;
  const avatarUrl = avatarPath ? ((await signedAvatarUrls(admin, [avatarPath])).get(avatarPath) ?? null) : null;

  return {
    id: profile.id as string,
    displayName: profile.display_name as string,
    nickname: (profile.nickname as string | null) ?? null,
    label: guestLabel(profile.display_name as string, (profile.nickname as string | null) ?? null),
    loginName: profile.login_name as string,
    avatarUrl,
    pin: (ok(pin) as { pin: string } | null)?.pin ?? null,
    checkedInAt: (profile.checked_in_at as string | null) ?? null,
    rulesAcceptedAt: (profile.rules_accepted_at as string | null) ?? null,
    disabled: profile.disabled_at !== null,
    faceId: (passkeys.count ?? 0) > 0,
    pushEnabled: (pushes.count ?? 0) > 0,
    loginLock,
    points: { ...pointsBreakdown(total, bonusSum, malusTotals.received + malusTotals.penalties), rank },
    bonuses,
    malus: malusReports,
    malusPenalties,
    team,
    groups,
    phase: set.phase as Phase,
    missions,
    pendingSubmissionByAssignment,
    photos,
    shuttle: {
      out: profile.shuttle_out as boolean,
      back: profile.shuttle_back as boolean,
      boarded: profile.back_boarded_at !== null,
      trip: effectiveTrip(set.shuttle_trip as ShuttleMode, (set.shuttle_return_at as string | null) ?? null, new Date()),
    },
    songs: (ok(songs) ?? []) as GuestDetail["songs"],
  };
}
