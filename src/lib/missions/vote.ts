import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveMissionCommands } from "./commands";

export type OpenVote = {
  pollId: number;
  isDuel: boolean;
  title: string;
  /** Who the vote is about: the recipient's name, or the team label for a group mission. */
  subject: string;
  /** The two contenders of a duel (what a vote picks); empty for a normal vote. */
  options: { assignmentId: number; name: string }[];
  closesAt: string;
};

export type StartVoteResult = "ok" | "not_yours" | "not_vote" | "already" | "closed" | "expired" | "inactive" | "unknown";
export type CastVoteResult = "ok" | "closed" | "not_voter" | "already" | "invalid" | "unknown";
export type VoteAnswer = "yes" | "no" | "skip" | { pick: number };

const START_RESULTS: StartVoteResult[] = ["ok", "not_yours", "not_vote", "already", "closed", "expired", "inactive"];
const CAST_RESULTS: CastVoteResult[] = ["ok", "closed", "not_voter", "already", "invalid"];

/** "Fatto! Fate votare": opens the vote on one of the caller's assignments. */
export async function startVoteCore(client: SupabaseClient, assignmentId: number): Promise<StartVoteResult> {
  const { data, error } = await client.rpc("start_vote", { p_assignment: assignmentId });
  if (error) return "unknown";
  return START_RESULTS.find((r) => r === data) ?? "unknown";
}

/** The caller's vote on a poll: yes/no/skip, or the contender picked in a duel. */
export async function castVoteCore(client: SupabaseClient, pollId: number, answer: VoteAnswer): Promise<CastVoteResult> {
  const args =
    typeof answer === "string"
      ? { p_poll: pollId, p_answer: answer }
      : { p_poll: pollId, p_answer: "pick", p_pick: answer.pick };
  const { data, error } = await client.rpc("cast_vote", args);
  if (error) return "unknown";
  return CAST_RESULTS.find((r) => r === data) ?? "unknown";
}

/** Host only: settles a tied duel vote in favour of one contender. false when it cannot be decided. */
export async function decideDuelVoteCore(
  client: SupabaseClient,
  pollId: number,
  winnerAssignmentId: number,
): Promise<boolean> {
  const { data, error } = await client.rpc("decide_duel_vote", { p_poll: pollId, p_winner: winnerAssignmentId });
  if (error) return false;
  return data === true;
}

/** Badge text for a vote that ended without a winner: "Nessun voto" or "Pareggio 2 – 2". */
export function voteTieBadge(countA: number | null, countB: number | null): string {
  const a = countA ?? 0;
  const b = countB ?? 0;
  return a === 0 && b === 0 ? "Nessun voto" : `Pareggio ${a} – ${b}`;
}

/** Badge text for a vote the public decided, e.g. "Deciso dal pubblico 3 – 1". */
export function votePublicBadge(countA: number | null, countB: number | null): string {
  return `Deciso dal pubblico ${countA ?? 0} – ${countB ?? 0}`;
}

type OpenVoteRow = {
  poll_id: number;
  is_duel: boolean;
  mission_title: string | null;
  subject_name: string | null;
  a_assignment: number | null;
  a_name: string | null;
  b_assignment: number | null;
  b_name: string | null;
  random_person_name: string | null;
  random_group_name: string | null;
  closes_at: string;
};

/** Votes still open that the caller has yet to answer; the title has its commands resolved. */
export async function loadOpenVotes(client: SupabaseClient): Promise<OpenVote[]> {
  const { data, error } = await client.rpc("open_votes");
  if (error) {
    console.error("open_votes failed", error);
    return [];
  }
  return ((data ?? []) as OpenVoteRow[]).map((r) => ({
    pollId: Number(r.poll_id),
    isDuel: r.is_duel,
    title:
      resolveMissionCommands(r.mission_title ?? "", { person: r.random_person_name, team: r.random_group_name }) ?? "",
    subject: r.subject_name ?? "",
    options:
      r.is_duel && r.a_assignment != null && r.b_assignment != null
        ? [
            { assignmentId: Number(r.a_assignment), name: r.a_name ?? "" },
            { assignmentId: Number(r.b_assignment), name: r.b_name ?? "" },
          ]
        : [],
    closesAt: r.closes_at,
  }));
}
