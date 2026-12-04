import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeTextProof } from "./text-proof";

export type SubmissionError = "already_submitted" | "phase_closed" | "expired" | "inactive" | "duel_lost" | "vote_mission" | "unknown";
export type SubmissionStatus = "approved" | "pending";
/** On success, `status` is what the database stored (the per-mission auto_approve trigger decides it). */
export type SubmissionResult =
  | { ok: true; status: SubmissionStatus }
  | { ok: false; error: SubmissionError };

export async function createSubmissionCore(
  client: SupabaseClient,
  userId: string,
  input: { id?: string; assignmentId: number; photoPath: string | null; note?: string },
): Promise<SubmissionResult> {
  const { data: assignment } = await client
    .from("assignments")
    .select("id, expires_at, missions(requires_photo, requires_text, active)")
    .eq("id", input.assignmentId)
    .maybeSingle();
  const mission = assignment?.missions as
    | { requires_photo: boolean; requires_text?: boolean; active: boolean }
    | { requires_photo: boolean; requires_text?: boolean; active: boolean }[]
    | null
    | undefined;
  const m = Array.isArray(mission) ? mission[0] : mission;
  const requiresPhoto = m?.requires_photo;
  if (requiresPhoto === undefined) {
    // Not visible to this user (wrong phase or not theirs): decide by phase.
    return { ok: false, error: (await phaseClosed(client)) ? "phase_closed" : "unknown" };
  }

  if (m && m.active === false) return { ok: false, error: "inactive" };

  if (await isExpired(client, assignment?.expires_at as string | null | undefined)) {
    return { ok: false, error: "expired" };
  }

  const textProof = m?.requires_text ? normalizeTextProof(input.note) : null;
  if (m?.requires_text) {
    if (input.photoPath !== null || textProof === null) return { ok: false, error: "unknown" };
  } else if (requiresPhoto) {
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
    note: textProof ?? (input.note?.trim() ? input.note.trim() : null),
  };
  if (input.id) row.id = input.id;

  const { data: inserted, error } = await client
    .from("submissions")
    .insert(row)
    .select("status")
    .single();
  if (!error) return { ok: true, status: inserted?.status === "approved" ? "approved" : "pending" };
  if (error.code === "23505") {
    // The id is fixed by the client before sending: if this very submission is already stored,
    // an earlier attempt went through and only its response was lost.
    if (input.id) {
      const { data: mine } = await client
        .from("submissions")
        .select("status")
        .eq("id", input.id)
        .eq("submitted_by", userId)
        .eq("assignment_id", input.assignmentId)
        .maybeSingle();
      if (mine?.status === "approved" || mine?.status === "pending") return { ok: true, status: mine.status };
    }
    return { ok: false, error: "already_submitted" };
  }
  if (/vote_mission/.test(error.message)) return { ok: false, error: "vote_mission" };
  if (/duel_lost/.test(error.message)) return { ok: false, error: "duel_lost" };
  if (/inactive/.test(error.message)) return { ok: false, error: "inactive" };
  if (error.code === "42501" || /row-level security/i.test(error.message)) {
    if (await phaseClosed(client)) return { ok: false, error: "phase_closed" };
    const { data: again } = await client
      .from("assignments")
      .select("expires_at")
      .eq("id", input.assignmentId)
      .maybeSingle();
    if (await isExpired(client, again?.expires_at as string | null | undefined)) {
      return { ok: false, error: "expired" };
    }
  }
  return { ok: false, error: "unknown" };
}

async function phaseClosed(client: SupabaseClient): Promise<boolean> {
  const { data } = await client.from("event_settings").select("phase").eq("id", 1).maybeSingle();
  return !!data && data.phase !== "missions";
}

/** Compares against the database clock, not the Node clock. */
async function isExpired(client: SupabaseClient, expiresAt: string | null | undefined) {
  if (!expiresAt) return false;
  const { data } = await client.rpc("server_now");
  const now = typeof data === "string" ? Date.parse(data) : Date.now();
  return Date.parse(expiresAt) <= now;
}
