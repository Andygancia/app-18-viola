import { beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, resetDb } from "./helpers";

type Guest = Awaited<ReturnType<typeof createGuest>>;
type Row = { user_id: string; points: number; completed: number };

async function duelMission(points = 10): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind: "duel", title: "duello", points, requires_photo: false, active: true })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function makeDuel(missionId: number, aId: string, bId: string) {
  const { data: d, error } = await admin
    .from("duels")
    .insert({ mission_id: missionId })
    .select("id")
    .single();
  if (error) throw error;
  const now = new Date().toISOString();
  const { data: rows, error: aErr } = await admin
    .from("assignments")
    .insert([
      { mission_id: missionId, user_id: aId, duel_id: d.id, released_at: now },
      { mission_id: missionId, user_id: bId, duel_id: d.id, released_at: now },
    ])
    .select("id, user_id");
  if (aErr) throw aErr;
  return {
    duelId: d.id as number,
    a: rows!.find((r) => r.user_id === aId)!.id as number,
    b: rows!.find((r) => r.user_id === bId)!.id as number,
  };
}

function send(g: Guest, assignmentId: number) {
  return g.client
    .from("submissions")
    .insert({ assignment_id: assignmentId, submitted_by: g.id, photo_path: null })
    .select("id, status, reviewed_at")
    .single();
}

async function board(host: Guest): Promise<Map<string, Row>> {
  const { data, error } = await host.client.rpc("leaderboard");
  if (error) throw error;
  return new Map((data as Row[]).map((r) => [r.user_id, r]));
}

async function setStatus(submissionId: string, status: string) {
  const { error } = await admin.from("submissions").update({ status }).eq("id", submissionId);
  if (error) throw error;
}

describe("duel", () => {
  let host: Guest;
  let a: Guest;
  let b: Guest;
  beforeEach(async () => {
    await resetDb();
    const { error } = await admin
      .from("event_settings")
      .update({ phase: "missions", auto_approve: false })
      .eq("id", 1);
    if (error) throw error;
    host = await createGuest("host", { host: true });
    a = await createGuest("anna");
    b = await createGuest("bruno");
  });

  it("duel proofs are approved even with auto-approve off", async () => {
    const d = await makeDuel(await duelMission(), a.id, b.id);
    const { data, error } = await send(a, d.a);
    expect(error).toBeNull();
    expect(data!.status).toBe("approved");
    expect(data!.reviewed_at).not.toBeNull();
  });

  it("send time is the server save time, not the client's", async () => {
    const d = await makeDuel(await duelMission(), a.id, b.id);
    const forged = new Date(Date.now() - 3_600_000).toISOString();
    const { data, error } = await a.client
      .from("submissions")
      .insert({ assignment_id: d.a, submitted_by: a.id, photo_path: null, created_at: forged })
      .select("created_at")
      .single();
    expect(error).toBeNull();
    expect(Math.abs(Date.now() - new Date(data!.created_at).getTime())).toBeLessThan(60_000);
  });

  it("only the first approved proof scores", async () => {
    const d = await makeDuel(await duelMission(10), a.id, b.id);
    expect((await send(a, d.a)).error).toBeNull();
    const lost = await send(b, d.b);
    expect(lost.error?.message).toContain("duel_lost");
    const rows = await board(host);
    expect(rows.get(a.id)).toMatchObject({ points: 10, completed: 1 });
    expect(rows.get(b.id)).toMatchObject({ points: 0, completed: 0 });
    const pa = await a.client.rpc("my_points");
    const pb = await b.client.rpc("my_points");
    expect(pa.data).toBe(10);
    expect(pb.data).toBe(0);
  });

  it("rejecting the winner reopens the duel for the other", async () => {
    const d = await makeDuel(await duelMission(10), a.id, b.id);
    const first = await send(a, d.a);
    await setStatus(first.data!.id, "rejected");
    expect((await send(b, d.b)).error).toBeNull();
    const rows = await board(host);
    expect(rows.get(a.id)!.points).toBe(0);
    expect(rows.get(b.id)!.points).toBe(10);
  });

  it("earliest send wins regardless of approval order", async () => {
    const d = await makeDuel(await duelMission(10), a.id, b.id);
    const first = await send(a, d.a);
    await setStatus(first.data!.id, "rejected");
    expect((await send(b, d.b)).error).toBeNull();
    await setStatus(first.data!.id, "approved");
    const rows = await board(host);
    expect(rows.get(a.id)!.points).toBe(10);
    expect(rows.get(b.id)!.points).toBe(0);
  });

  it("expired duel stays closed after rejecting the winner", async () => {
    const d = await makeDuel(await duelMission(10), a.id, b.id);
    const first = await send(a, d.a);
    const past = new Date(Date.now() - 60_000).toISOString();
    const { error: eErr } = await admin
      .from("assignments")
      .update({ expires_at: past })
      .in("id", [d.a, d.b]);
    if (eErr) throw eErr;
    await setStatus(first.data!.id, "rejected");
    expect((await send(b, d.b)).error?.code).toBe("42501");
    expect((await send(a, d.a)).error?.code).toBe("42501");
    const rows = await board(host);
    expect(rows.get(a.id)!.points).toBe(0);
    expect(rows.get(b.id)!.points).toBe(0);
  });

  it("concurrent proofs produce one winner", async () => {
    const d = await makeDuel(await duelMission(10), a.id, b.id);
    const results = await Promise.all([send(a, d.a), send(b, d.b)]);
    const ok = results.filter((r) => r.error === null);
    const lost = results.filter((r) => r.error !== null);
    expect(ok).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect(lost[0].error!.message).toContain("duel_lost");
    const { data: approved, error } = await admin
      .from("submissions")
      .select("id")
      .in("assignment_id", [d.a, d.b])
      .eq("status", "approved");
    if (error) throw error;
    expect(approved).toHaveLength(1);
    const rows = await board(host);
    expect(rows.get(a.id)!.points + rows.get(b.id)!.points).toBe(10);
  });

  it("reset evening clears duels", async () => {
    await makeDuel(await duelMission(), a.id, b.id);
    const { error } = await admin.rpc("reset_evening");
    expect(error).toBeNull();
    const { count } = await admin.from("duels").select("id", { count: "exact", head: true });
    expect(count).toBe(0);
  });
});
