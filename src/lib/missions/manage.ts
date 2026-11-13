import type { SupabaseClient } from "@supabase/supabase-js";

export type MissionInput = {
  id?: number;
  kind: "individual" | "specific" | "group";
  title: string;
  description: string;
  points: number;
  requiresPhoto: boolean;
  targetUserId?: string;
  active: boolean;
};

export type UpsertResult = { ok: true; id: number } | { ok: false; error: "invalid" };

const KINDS = ["individual", "specific", "group"];

export async function upsertMissionCore(
  client: SupabaseClient,
  input: MissionInput,
): Promise<UpsertResult> {
  const invalid = { ok: false, error: "invalid" } as const;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const description = typeof input.description === "string" ? input.description : "";
  if (title.length < 1 || title.length > 120) return invalid;
  if (description.length > 1000) return invalid;
  if (!Number.isInteger(input.points) || input.points < 1 || input.points > 1000) return invalid;
  if (!KINDS.includes(input.kind)) return invalid;
  if (input.id !== undefined && !Number.isInteger(input.id)) return invalid;
  const specific = input.kind === "specific";
  if (specific && !input.targetUserId) return invalid;

  const row = {
    kind: input.kind,
    title,
    description,
    points: input.points,
    requires_photo: input.requiresPhoto,
    target_user_id: specific ? input.targetUserId! : null,
    active: input.active,
  };

  let id: number;
  if (input.id !== undefined) {
    const { error } = await client.from("missions").update(row).eq("id", input.id);
    if (error) throw new Error(error.message);
    id = input.id;
  } else {
    const { data, error } = await client.from("missions").insert(row).select("id").single();
    if (error) throw new Error(error.message);
    id = data.id as number;
  }

  if (specific) {
    const { data: s, error: sErr } = await client
      .from("event_settings")
      .select("phase")
      .eq("id", 1)
      .single();
    if (sErr) throw new Error(sErr.message);
    if (s.phase === "missions") {
      const { error } = await client
        .from("assignments")
        .upsert(
          { mission_id: id, user_id: input.targetUserId! },
          { onConflict: "mission_id,user_id", ignoreDuplicates: true },
        );
      if (error) throw new Error(error.message);
    }
  }
  return { ok: true, id };
}
