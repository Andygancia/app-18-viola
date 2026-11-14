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
  const { data, error } = await supabase
    .from("missions")
    .update({ audience })
    .eq("id", missionId)
    .in("kind", ["individual", "group"])
    .select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) return { ok: false, error: "not_found" };

  const { error: dErr } = await supabase.from("mission_audience").delete().eq("mission_id", missionId);
  if (dErr) throw new Error(dErr.message);
  const unique = audience === "all" ? [] : [...new Set(userIds)];
  if (unique.length) {
    const { error: iErr } = await supabase
      .from("mission_audience")
      .insert(unique.map((user_id) => ({ mission_id: missionId, user_id })));
    if (iErr) throw new Error(iErr.message);
  }
  return { ok: true };
}
