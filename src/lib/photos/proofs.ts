import type { SupabaseClient } from "@supabase/supabase-js";
import { publicName } from "@/lib/leaderboard";
import { resolveMissionCommands, teamLabel } from "@/lib/missions/commands";
import { duelBadge, type DuelOutcome } from "@/lib/missions/duel";
import { guestLabel } from "@/lib/profile/label";

export type ProofStatus = "pending" | "approved" | "rejected";

/** A proof photo of the live evening, described for the gallery and the archive. */
export type ProofPhoto = {
  id: string;
  status: ProofStatus;
  photoPath: string;
  mission: string;
  who: string;
  duel?: string;
  createdAt: string;
};

/** "visible": approved + pending (Foto, "Tutte"); "all" also includes rejected (Salva serata). */
export type ProofFilter = "visible" | "approved" | "all";

type One<T> = T | T[] | null;
function one<T>(v: One<T>): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

type Row = {
  id: string;
  status: ProofStatus;
  photo_path: string;
  created_at: string;
  // Saved when the guest was deleted (migration 0015); the joined data may then be gone.
  mission_title: string | null;
  author_label: string | null;
  assignments: One<{
    id: number;
    duel_id: number | null;
    group_id: number | null;
    missions: One<{ title: string | null }>;
    random_person: One<{ display_name: string; nickname: string | null }>;
    random_group: One<{ id: number; name: string | null }>;
    profiles: One<{ display_name: string; nickname: string | null }>;
    groups: One<{ name: string | null }>;
  }>;
};

/** Proofs with a photo, newest first. `client` must be a host session client. */
export async function loadProofPhotos(client: SupabaseClient, filter: ProofFilter): Promise<ProofPhoto[]> {
  let query = client
    .from("submissions")
    .select(
      "id, status, photo_path, created_at, mission_title, author_label, assignments(id, duel_id, group_id, missions(title), random_person:profiles!assignments_random_person_id_fkey(display_name, nickname), random_group:groups!assignments_random_group_id_fkey(id, name), profiles!assignments_user_id_fkey(display_name, nickname), groups!assignments_group_id_fkey(name))",
    )
    .not("photo_path", "is", null)
    .order("created_at", { ascending: false });
  if (filter === "approved") query = query.eq("status", "approved");
  else if (filter === "visible") query = query.neq("status", "rejected");
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[];

  // One duel_status call, only when a listed proof belongs to a duel; a failure just hides the badges.
  const outcomes = new Map<number, DuelOutcome>();
  if (rows.some((r) => one(r.assignments)?.duel_id != null)) {
    const { data: duels, error: dErr } = await client.rpc("duel_status");
    if (dErr) console.error("duel_status failed", dErr);
    for (const d of (duels ?? []) as { assignment_id: number; outcome: DuelOutcome }[]) {
      outcomes.set(d.assignment_id, d.outcome);
    }
  }

  // Embeds are left joins: proofs of deleted guests (no assignment or profile) are listed too.
  return rows.map((r) => {
    const a = one(r.assignments);
    const rawTitle = one(a?.missions ?? null)?.title ?? r.mission_title ?? "Missione";
    const drawn = one(a?.random_person ?? null);
    const drawnGroup = one(a?.random_group ?? null);
    const mission =
      resolveMissionCommands(rawTitle, {
        person: drawn ? publicName(drawn) : null,
        team: drawnGroup ? teamLabel(drawnGroup) : null,
      }) ?? rawTitle;
    const profile = one(a?.profiles ?? null);
    const who = a?.group_id
      ? teamLabel({ id: a.group_id, name: one(a.groups)?.name ?? null })
      : profile
        ? guestLabel(profile.display_name, profile.nickname)
        : (r.author_label ?? "Invitato");
    const outcome = a?.duel_id != null ? outcomes.get(a.id) : undefined;
    return {
      id: r.id,
      status: r.status,
      photoPath: r.photo_path,
      mission,
      who,
      duel: outcome ? duelBadge(outcome) : undefined,
      createdAt: r.created_at,
    };
  });
}
