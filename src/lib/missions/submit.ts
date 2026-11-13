import type { SupabaseClient } from "@supabase/supabase-js";

export type SubmissionError = "already_submitted" | "phase_closed" | "unknown";
export type SubmissionResult = { ok: true } | { ok: false; error: SubmissionError };

export async function createSubmissionCore(
  client: SupabaseClient,
  userId: string,
  input: { id?: string; assignmentId: number; photoPath: string | null; note?: string },
): Promise<SubmissionResult> {
  const { data: assignment } = await client
    .from("assignments")
    .select("id, missions(requires_photo)")
    .eq("id", input.assignmentId)
    .maybeSingle();
  const mission = assignment?.missions as
    | { requires_photo: boolean }
    | { requires_photo: boolean }[]
    | null
    | undefined;
  const requiresPhoto = Array.isArray(mission) ? mission[0]?.requires_photo : mission?.requires_photo;
  if (requiresPhoto === undefined) {
    // Not visible to this user (wrong phase or not theirs): decide by phase.
    return { ok: false, error: (await phaseClosed(client)) ? "phase_closed" : "unknown" };
  }

  if (requiresPhoto) {
    if (!input.id || input.photoPath !== `${userId}/${input.id}.jpg`) {
      return { ok: false, error: "unknown" };
    }
  } else if (input.photoPath !== null) {
    return { ok: false, error: "unknown" };
  }

  const row: Record<string, unknown> = {
    assignment_id: input.assignmentId,
    submitted_by: userId,
    photo_path: input.photoPath,
    note: input.note?.trim() ? input.note.trim() : null,
  };
  if (input.id) row.id = input.id;

  const { error } = await client.from("submissions").insert(row);
  if (!error) return { ok: true };
  if (error.code === "23505") return { ok: false, error: "already_submitted" };
  if (error.code === "42501" || /row-level security/i.test(error.message)) {
    if (await phaseClosed(client)) return { ok: false, error: "phase_closed" };
  }
  return { ok: false, error: "unknown" };
}

async function phaseClosed(client: SupabaseClient): Promise<boolean> {
  const { data } = await client.from("event_settings").select("phase").eq("id", 1).maybeSingle();
  return !!data && data.phase !== "missions";
}
