"use server";

import { revalidatePath } from "next/cache";
import { requireHostForAction } from "@/lib/auth/require-host";
import { upsertMissionCore, type MissionInput } from "@/lib/missions/manage";
import { startMissionsPhase } from "@/lib/missions/phase";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Phase } from "@/lib/types";

function fail(message: string): never {
  throw new Error(message);
}

export async function setCheckedIn(userId: string, checkedIn: boolean): Promise<void> {
  await requireHostForAction();
  // Authenticated users cannot update checked_in_at: use the service role after the host check.
  const { error } = await createAdminClient()
    .from("profiles")
    .update({ checked_in_at: checkedIn ? new Date().toISOString() : null })
    .eq("id", userId);
  if (error) fail(error.message);
  revalidatePath("/host", "layout");
}

export async function setSongPlayed(id: number, played: boolean): Promise<void> {
  const { supabase } = await requireHostForAction();
  const { error } = await supabase.from("song_requests").update({ played }).eq("id", id);
  if (error) fail(error.message);
  revalidatePath("/host", "layout");
}

export async function upsertInfoSection(input: {
  id?: number;
  title: string;
  body: string;
  position: number;
  isRule: boolean;
}): Promise<void> {
  const { supabase } = await requireHostForAction();
  const row = {
    title: input.title.trim(),
    body: input.body,
    position: Number.isFinite(input.position) ? Math.trunc(input.position) : 0,
    is_rule: input.isRule,
  };
  const { error } =
    input.id !== undefined
      ? await supabase.from("info_sections").update(row).eq("id", input.id)
      : await supabase.from("info_sections").insert(row);
  if (error) fail(error.message);
  revalidatePath("/host/info");
  revalidatePath("/home");
}

export async function deleteInfoSection(id: number): Promise<void> {
  const { supabase } = await requireHostForAction();
  const { error } = await supabase.from("info_sections").delete().eq("id", id);
  if (error) fail(error.message);
  revalidatePath("/host/info");
  revalidatePath("/home");
}

export async function updateSettings(
  patch: Partial<{
    joinCode: string;
    individualPerPlayer: number;
    groupSize: number;
    maxSongsPerGuest: number;
    autoApprove: boolean;
    leaderboardVisible: boolean;
  }>,
): Promise<void> {
  const { supabase } = await requireHostForAction();
  const row: Record<string, string | number | boolean> = {};

  if (patch.joinCode !== undefined) {
    const code = patch.joinCode.trim();
    if (code.length < 4 || code.length > 32) fail("invalid_join_code");
    row.join_code = code;
  }
  const ints: [keyof typeof patch, string, number][] = [
    ["individualPerPlayer", "individual_per_player", 1],
    ["groupSize", "group_size", 2],
    ["maxSongsPerGuest", "max_songs_per_guest", 1],
  ];
  for (const [key, column, min] of ints) {
    const value = patch[key];
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
      fail(`invalid_${column}`);
    }
    row[column] = value;
  }
  if (patch.autoApprove !== undefined) row.auto_approve = patch.autoApprove;
  if (patch.leaderboardVisible !== undefined) row.leaderboard_visible = patch.leaderboardVisible;

  if (Object.keys(row).length === 0) return;
  const { error } = await supabase.from("event_settings").update(row).eq("id", 1);
  if (error) fail(error.message);
  revalidatePath("/host", "layout");
}

export async function setPhase(
  phase: Phase,
): Promise<{ players: number; groups: number; assignments: number } | void> {
  const { supabase } = await requireHostForAction();
  if (phase === "missions") {
    const summary = await startMissionsPhase(createAdminClient());
    revalidatePath("/host", "layout");
    revalidatePath("/home");
    return summary;
  }
  if (phase !== "finished" && phase !== "arrival") fail("invalid_phase");
  const { error } = await supabase.from("event_settings").update({ phase }).eq("id", 1);
  if (error) fail(error.message);
  revalidatePath("/host", "layout");
  revalidatePath("/home");
}

export async function upsertMission(input: MissionInput): Promise<void> {
  const { supabase } = await requireHostForAction();
  const res = await upsertMissionCore(supabase, input);
  if (!res.ok) fail(res.error);
  revalidatePath("/host/missions");
  revalidatePath("/home");
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function reviewSubmission(
  id: string,
  decision: "approved" | "rejected",
): Promise<void> {
  const { supabase } = await requireHostForAction();
  if (typeof id !== "string" || !UUID_RE.test(id)) fail("invalid");
  if (decision !== "approved" && decision !== "rejected") fail("invalid");
  const { error } = await supabase
    .from("submissions")
    .update({ status: decision, reviewed_at: new Date().toISOString() })
    .eq("id", id);
  if (error) fail(error.message);
  revalidatePath("/host", "layout");
  revalidatePath("/home");
}

export async function getProofUrl(path: string): Promise<string> {
  const { supabase } = await requireHostForAction();
  const { data, error } = await supabase.storage.from("proofs").createSignedUrl(path, 3600);
  if (error || !data) fail(error?.message ?? "no_url");
  return data.signedUrl;
}
