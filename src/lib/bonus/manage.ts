import type { SupabaseClient } from "@supabase/supabase-js";

export type BonusError = "no_guests" | "invalid_guest" | "invalid_points";

export type BonusRow = {
  id: number;
  user_id: string;
  display_name: string;
  nickname: string | null;
  points: number;
  kind: "bonus" | "balance";
  created_at: string;
};

/** Awards `points` (integer 1-1000) to each guest in one atomic RPC; notifies them too. */
export async function awardBonusCore(
  admin: SupabaseClient,
  userIds: string[],
  points: number,
): Promise<{ error: BonusError | null }> {
  if (!Number.isInteger(points) || points < 1 || points > 1000) {
    return { error: "invalid_points" };
  }
  const { error } = await admin.rpc("award_bonus", { p_user_ids: userIds, p_points: points });
  if (!error) return { error: null };
  const msg = error.message ?? "";
  if (msg.includes("no_guests")) return { error: "no_guests" };
  if (msg.includes("invalid_guest")) return { error: "invalid_guest" };
  if (msg.includes("invalid_points")) return { error: "invalid_points" };
  throw new Error(msg);
}

/** Removes a bonus by id. A missing row is not an error; no notification is sent. */
export async function revokeBonusCore(admin: SupabaseClient, id: number): Promise<void> {
  const { error } = await admin.from("bonus_points").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** All bonuses, newest first, with the guest's names. */
export async function listBonusesCore(admin: SupabaseClient): Promise<BonusRow[]> {
  const { data, error } = await admin
    .from("bonus_points")
    .select("id, user_id, points, kind, created_at, profiles!inner(display_name, nickname)")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => {
    const p = (Array.isArray(r.profiles) ? r.profiles[0] : r.profiles) as {
      display_name: string;
      nickname: string | null;
    };
    return {
      id: r.id as number,
      user_id: r.user_id as string,
      display_name: p.display_name,
      nickname: p.nickname,
      points: r.points as number,
      kind: r.kind as "bonus" | "balance",
      created_at: r.created_at as string,
    };
  });
}
