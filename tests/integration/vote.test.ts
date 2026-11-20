import { beforeEach, describe, expect, it } from "vitest";
import { loadMissions } from "@/lib/missions/load";
import { castVoteCore, decideDuelVoteCore, loadOpenVotes, startVoteCore } from "@/lib/missions/vote";
import { admin, createGuest, resetDb } from "./helpers";

type Guest = Awaited<ReturnType<typeof createGuest>>;

async function mission(kind: "individual" | "duel", title: string): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind, title, points: 10, requires_photo: false, active: true })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function nameOf(g: Guest): Promise<string> {
  const { data, error } = await admin.from("profiles").select("display_name, nickname").eq("id", g.id).single();
  if (error) throw error;
  return (data.nickname ?? data.display_name) as string;
}

describe("vote core", () => {
  let anna: Guest;
  let paolo: Guest;
  beforeEach(async () => {
    await resetDb();
    const { error } = await admin.from("event_settings").update({ phase: "missions", auto_approve: false }).eq("id", 1);
    if (error) throw error;
    await createGuest("host", { host: true });
    anna = await createGuest("anna");
    paolo = await createGuest("paolo");
  });

  it("startVoteCore marks the card as a voting vote mission, others see the open vote", async () => {
    await createGuest("carla"); // keeps the vote open after paolo answers
    const m = await mission("individual", "Braccio di ferro /votazione");
    const { data: a, error } = await admin
      .from("assignments")
      .insert({ mission_id: m, user_id: anna.id, released_at: new Date().toISOString() })
      .select("id")
      .single();
    if (error) throw error;

    expect(await startVoteCore(anna.client, a.id as number)).toBe("ok");
    expect(await startVoteCore(anna.client, a.id as number)).toBe("already");

    const mine = await loadMissions(anna.client, anna.id);
    expect(mine.individual[0].vote).toBe(true);
    expect(mine.individual[0].status).toBe("voting");

    const open = await loadOpenVotes(paolo.client);
    expect(open).toHaveLength(1);
    expect(open[0].subject).toBe(await nameOf(anna));
    expect(open[0].title).toBe("Braccio di ferro");
    expect(open[0].isDuel).toBe(false);
    expect(open[0].options).toEqual([]);
    expect(await loadOpenVotes(anna.client)).toEqual([]);

    expect(await castVoteCore(paolo.client, open[0].pollId, "yes")).toBe("ok");
    expect(await castVoteCore(paolo.client, open[0].pollId, "yes")).toBe("already");
  });

  it("a duel vote lists both contenders and accepts a pick", async () => {
    const third = await createGuest("carla");
    const m = await mission("duel", "Duello /votazione");
    const { data: d, error } = await admin.from("duels").insert({ mission_id: m }).select("id").single();
    if (error) throw error;
    const now = new Date().toISOString();
    const { data: rows, error: aErr } = await admin
      .from("assignments")
      .insert([
        { mission_id: m, user_id: anna.id, duel_id: d.id, released_at: now },
        { mission_id: m, user_id: paolo.id, duel_id: d.id, released_at: now },
      ])
      .select("id, user_id");
    if (aErr) throw aErr;
    const aId = rows!.find((r) => r.user_id === anna.id)!.id as number;
    const bId = rows!.find((r) => r.user_id === paolo.id)!.id as number;

    expect(await startVoteCore(anna.client, aId)).toBe("ok");
    const open = await loadOpenVotes(third.client);
    expect(open).toHaveLength(1);
    expect(open[0].isDuel).toBe(true);
    expect(open[0].options).toEqual([
      { assignmentId: aId, name: await nameOf(anna) },
      { assignmentId: bId, name: await nameOf(paolo) },
    ]);
    expect(await castVoteCore(third.client, open[0].pollId, { pick: aId })).toBe("ok");
  });

  it("decideDuelVoteCore lets the host settle a tied duel vote", async () => {
    const host = await createGuest("capo", { host: true });
    const m = await mission("duel", "Duello /votazione");
    const { data: d, error } = await admin.from("duels").insert({ mission_id: m }).select("id").single();
    if (error) throw error;
    const now = new Date().toISOString();
    const { data: rows, error: aErr } = await admin
      .from("assignments")
      .insert([
        { mission_id: m, user_id: anna.id, duel_id: d.id, released_at: now },
        { mission_id: m, user_id: paolo.id, duel_id: d.id, released_at: now },
      ])
      .select("id, user_id");
    if (aErr) throw aErr;
    const aId = rows!.find((r) => r.user_id === anna.id)!.id as number;
    expect(await startVoteCore(anna.client, aId)).toBe("ok");
    const { data: poll, error: pErr } = await admin.from("polls").select("id").single();
    if (pErr) throw pErr;
    // Nobody else can vote, so the poll closed at once as a 0 - 0 tie with both proofs pending.
    expect(await decideDuelVoteCore(host.client, poll.id as number, 999999)).toBe(false);
    expect(await decideDuelVoteCore(host.client, poll.id as number, aId)).toBe(true);
    const { data: subs } = await admin.from("submissions").select("assignment_id, status");
    expect(subs!.find((s) => s.assignment_id === aId)!.status).toBe("approved");
    expect(subs!.filter((s) => s.status === "rejected")).toHaveLength(1);
  });
});
