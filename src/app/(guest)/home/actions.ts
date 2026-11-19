"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { validateSong } from "@/lib/songs";
import { createSubmissionCore, type SubmissionResult } from "@/lib/missions/submit";
import { saveProfileCore, type SaveProfileResult } from "@/lib/profile/save";

/** Records that the guest read the rules. `ok: false` when not signed in or the update failed. */
export async function acceptRules(): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false };
  const { error } = await supabase
    .from("profiles")
    .update({ rules_accepted_at: new Date().toISOString() })
    .eq("id", data.user.id);
  if (error) return { ok: false };
  revalidatePath("/home");
  return { ok: true };
}

export async function addSong(input: {
  title: string;
  artist?: string;
}): Promise<{ ok: true } | { ok: false; error: "song_limit_reached" | "invalid" }> {
  const song = validateSong(input);
  if (!song) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false, error: "invalid" };
  const { error } = await supabase
    .from("song_requests")
    .insert({ user_id: data.user.id, ...song });
  if (error) {
    if (error.message.includes("song_limit_reached")) {
      return { ok: false, error: "song_limit_reached" };
    }
    return { ok: false, error: "invalid" };
  }
  revalidatePath("/home");
  return { ok: true };
}

export async function deleteSong(id: number): Promise<void> {
  const supabase = await createClient();
  await supabase.from("song_requests").delete().eq("id", id);
  revalidatePath("/home");
}

export async function createSubmission(input: {
  id?: string;
  assignmentId: number;
  photoPath: string | null;
  note?: string;
}): Promise<SubmissionResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false, error: "unknown" };
  const res = await createSubmissionCore(supabase, data.user.id, input);
  if (res.ok) revalidatePath("/home");
  return res;
}

export async function saveProfile(input: {
  nickname: string;
  avatarPath?: string | null;
}): Promise<SaveProfileResult | { ok: false; error: "unknown" }> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false, error: "unknown" };
  const res = await saveProfileCore(supabase, data.user.id, input);
  if (res.ok) {
    revalidatePath("/home");
    revalidatePath("/leaderboard");
  }
  return res;
}
