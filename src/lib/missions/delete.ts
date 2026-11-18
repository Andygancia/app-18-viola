import type { SupabaseClient } from "@supabase/supabase-js";
import { teamLabel } from "./commands";
import { guestLabel } from "@/lib/profile/label";

export type DeleteMissionResult = { ok: true } | { ok: false; error: "not_found" };

type AssignmentRow = {
  id: number;
  group_id: number | null;
  groups: { name: string | null } | { name: string | null }[] | null;
  profiles:
    | { display_name: string; nickname: string | null }
    | { display_name: string; nickname: string | null }[]
    | null;
};

function one<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

/** How many assignments and proofs would go with / be orphaned by deleting this mission. */
export async function missionDeleteInfoCore(
  client: SupabaseClient,
  id: number,
): Promise<{ recipients: number; proofs: number }> {
  const { data, error } = await client.from("assignments").select("id").eq("mission_id", id);
  if (error) throw new Error(error.message);
  const ids = (data ?? []).map((r) => r.id as number);
  if (ids.length === 0) return { recipients: 0, proofs: 0 };
  const { count, error: sErr } = await client
    .from("submissions")
    .select("id", { count: "exact", head: true })
    .in("assignment_id", ids);
  if (sErr) throw new Error(sErr.message);
  return { recipients: ids.length, proofs: count ?? 0 };
}

/**
 * Deletes a mission. Its proofs survive (assignment_id goes null), so first copy the mission
 * title and author label onto them, only where still null (same as the 0015 profile trigger).
 */
export async function deleteMissionCore(client: SupabaseClient, id: number): Promise<DeleteMissionResult> {
  const { data: mission, error: mErr } = await client
    .from("missions")
    .select("id, title")
    .eq("id", id)
    .maybeSingle();
  if (mErr) throw new Error(mErr.message);
  if (!mission) return { ok: false, error: "not_found" };

  const { data, error } = await client
    .from("assignments")
    .select("id, group_id, groups!assignments_group_id_fkey(name), profiles!assignments_user_id_fkey(display_name, nickname)")
    .eq("mission_id", id);
  if (error) throw new Error(error.message);

  for (const a of (data ?? []) as unknown as AssignmentRow[]) {
    const profile = one(a.profiles);
    const label = a.group_id
      ? teamLabel({ id: a.group_id, name: one(a.groups)?.name ?? null })
      : profile
        ? guestLabel(profile.display_name, profile.nickname)
        : null;
    const { error: tErr } = await client
      .from("submissions")
      .update({ mission_title: mission.title })
      .eq("assignment_id", a.id)
      .is("mission_title", null);
    if (tErr) throw new Error(tErr.message);
    if (label !== null) {
      const { error: lErr } = await client
        .from("submissions")
        .update({ author_label: label })
        .eq("assignment_id", a.id)
        .is("author_label", null);
      if (lErr) throw new Error(lErr.message);
    }
  }

  const { data: deleted, error: dErr } = await client.from("missions").delete().eq("id", id).select("id");
  if (dErr) throw new Error(dErr.message);
  if (!deleted || deleted.length === 0) return { ok: false, error: "not_found" };
  return { ok: true };
}
