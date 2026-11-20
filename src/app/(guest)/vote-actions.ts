"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  castVoteCore,
  loadOpenVotes,
  startVoteCore,
  type CastVoteResult,
  type OpenVote,
  type StartVoteResult,
  type VoteAnswer,
} from "@/lib/missions/vote";

/** "Fatto! Fate votare" on one of the guest's missions. */
export async function startVote(assignmentId: number): Promise<StartVoteResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return "unknown";
  const res = await startVoteCore(supabase, assignmentId);
  if (res === "ok") revalidatePath("/home");
  return res;
}

export async function castVote(pollId: number, answer: VoteAnswer): Promise<CastVoteResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return "unknown";
  return castVoteCore(supabase, pollId, answer);
}

/** Open votes the guest still has to answer (polled by the app). */
export async function fetchOpenVotes(): Promise<OpenVote[]> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return [];
  return loadOpenVotes(supabase);
}
