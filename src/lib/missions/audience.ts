import type { SupabaseClient } from "@supabase/supabase-js";

export type Audience = "all" | "except" | "only";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function audienceLabel(audience: Audience, names: string[]): string | null {
  if (audience === "only") {
    return names.length
      ? `Solo: ${names.join(", ")}`
      : "Nessuno selezionato: questa missione non arriverà a nessuno";
  }
  if (audience === "except") return `Esclusi: ${names.length}`;
  return null;
}

export async function setMissionAudienceCore(
  supabase: SupabaseClient,
  input: { missionId: number; audience: Audience; userIds: string[] },
): Promise<{ ok: true } | { ok: false; error: "invalid" | "not_found" }> {
  const { missionId, audience, userIds } = input;
  if (
    !["all", "except", "only"].includes(audience) ||
    !Number.isInteger(missionId) ||
    !Array.isArray(userIds) ||
    !userIds.every((u) => typeof u === "string" && UUID_RE.test(u))
  ) {
    return { ok: false, error: "invalid" };
  }
  const { data, error } = await supabase.rpc("set_mission_audience", {
    p_mission_id: missionId,
    p_audience: audience,
    p_user_ids: userIds,
  });
  if (error) throw new Error(error.message);
  return data ? { ok: true } : { ok: false, error: "not_found" };
}

/** Ticks never carry over between "except" and "only": that would invert their meaning. */
export function nextAudienceSelection(
  next: Audience,
  saved: { audience: Audience; userIds: string[] },
  current: string[],
): string[] {
  if (next === "all") return current;
  return next === saved.audience ? saved.userIds : [];
}
