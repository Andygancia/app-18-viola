import { beforeEach, describe, expect, it } from "vitest";
import { deleteGuestCore } from "@/lib/guests/manage";
import { deleteProofCore } from "@/lib/missions/delete-proof";
import { loadMissions } from "@/lib/missions/load";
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

describe("duel notifications and status", () => {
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
    a = await createGuest("Anna");
    b = await createGuest("Bruno");
  });

  async function sfida(points = 10) {
    const id = await duelMission(points);
    const { error } = await admin.from("missions").update({ title: "Sfida" }).eq("id", id);
    if (error) throw error;
    return makeDuel(id, a.id, b.id);
  }

  async function duelNotifs(userId: string) {
    const { data, error } = await admin
      .from("notifications")
      .select("kind, title, body, url")
      .eq("user_id", userId)
      .eq("kind", "duel")
      .order("id");
    if (error) throw error;
    return data!;
  }

  it("first proof notifies winner and loser", async () => {
    const d = await sfida();
    expect((await send(a, d.a)).error).toBeNull();
    expect(await duelNotifs(a.id)).toEqual([
      { kind: "duel", title: "Hai vinto il duello!", body: "+10 punti · Sfida", url: "/missioni" },
    ]);
    expect(await duelNotifs(b.id)).toEqual([
      { kind: "duel", title: "Duello perso", body: "Anna è stato più veloce · Sfida", url: "/missioni" },
    ]);
  });

  it("rejecting the winner tells the other the duel is open again", async () => {
    const d = await sfida();
    const first = await send(a, d.a);
    await setStatus(first.data!.id, "rejected");
    const reopened = {
      kind: "duel",
      title: "Duello riaperto",
      body: "Puoi ancora vincere · Sfida",
      url: "/missioni",
    };
    expect((await duelNotifs(b.id)).slice(-1)).toEqual([reopened]);
    expect((await duelNotifs(a.id)).filter((n) => n.title === "Duello riaperto")).toHaveLength(0);
    expect((await send(b, d.b)).error).toBeNull();
    expect((await duelNotifs(b.id)).slice(-1)[0].title).toBe("Hai vinto il duello!");
    expect((await duelNotifs(a.id)).slice(-1)[0].title).toBe("Duello perso");
  });

  it("deleting the winner's proof reopens the duel", async () => {
    const d = await sfida();
    const first = await send(a, d.a);
    expect((await deleteProofCore(admin, first.data!.id)).ok).toBe(true);
    expect((await duelNotifs(b.id)).slice(-1)[0].title).toBe("Duello riaperto");
  });

  it("duel_status shows each guest only their own outcome", async () => {
    const d = await sfida();
    expect((await send(a, d.a)).error).toBeNull();
    const ra = await a.client.rpc("duel_status");
    expect(ra.error).toBeNull();
    expect(ra.data).toEqual([
      { assignment_id: d.a, user_id: a.id, opponent_id: b.id, opponent_name: "Bruno", outcome: "won" },
    ]);
    const rb = await b.client.rpc("duel_status");
    expect(rb.data).toEqual([
      { assignment_id: d.b, user_id: b.id, opponent_id: a.id, opponent_name: "Anna", outcome: "lost" },
    ]);
    const rh = await host.client.rpc("duel_status");
    expect(rh.data).toHaveLength(2);
    const rs = await admin.rpc("duel_status");
    expect(rs.error).toBeNull();
    expect(rs.data).toHaveLength(2);
  });

  it("duel_status is open before anyone sends", async () => {
    const d = await sfida();
    const ra = await a.client.rpc("duel_status");
    expect(ra.data).toMatchObject([{ assignment_id: d.a, outcome: "open" }]);
  });

  it("duel_status is empty for guests in the arrival phase", async () => {
    const d = await sfida();
    expect((await send(a, d.a)).error).toBeNull();
    const { error } = await admin.from("event_settings").update({ phase: "arrival" }).eq("id", 1);
    if (error) throw error;
    const ra = await a.client.rpc("duel_status");
    expect(ra.error).toBeNull();
    expect(ra.data).toEqual([]);
  });
});

describe("duel final fixes", () => {
  let a: Guest;
  let b: Guest;
  beforeEach(async () => {
    await resetDb();
    const { error } = await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    if (error) throw error;
    await createGuest("host", { host: true });
    a = await createGuest("anna");
    b = await createGuest("bruno");
  });

  async function reminded(userId: string): Promise<number> {
    const { data, error } = await admin
      .from("notifications")
      .select("id")
      .eq("user_id", userId)
      .eq("kind", "expiry_reminder");
    if (error) throw error;
    return data!.length;
  }

  async function nearExpiry(d: { a: number; b: number }) {
    const { error } = await admin
      .from("assignments")
      .update({
        released_at: new Date(Date.now() - 600_000).toISOString(),
        expires_at: new Date(Date.now() + 180_000).toISOString(),
      })
      .in("id", [d.a, d.b]);
    if (error) throw error;
  }

  it("the loser of a timed duel gets no expiry reminder", async () => {
    const d = await makeDuel(await duelMission(), a.id, b.id);
    expect((await send(a, d.a)).error).toBeNull();
    await nearExpiry(d);
    const { error } = await admin.rpc("send_expiry_reminders");
    expect(error).toBeNull();
    expect(await reminded(b.id)).toBe(0);
  });

  it("an open timed duel reminds both duellists", async () => {
    const d = await makeDuel(await duelMission(), a.id, b.id);
    await nearExpiry(d);
    const { error } = await admin.rpc("send_expiry_reminders");
    expect(error).toBeNull();
    expect(await reminded(a.id)).toBe(1);
    expect(await reminded(b.id)).toBe(1);
  });

  it("the survivor keeps the duel result when the opponent is deleted", async () => {
    const d = await makeDuel(await duelMission(10), a.id, b.id);
    expect((await send(a, d.a)).error).toBeNull();
    await deleteGuestCore(admin, b.id);
    const ra = await a.client.rpc("duel_status");
    expect(ra.error).toBeNull();
    expect(ra.data).toEqual([
      { assignment_id: d.a, user_id: a.id, opponent_id: null, opponent_name: null, outcome: "won" },
    ]);
    const cards = await loadMissions(a.client, a.id);
    expect(cards.duel[0].duel).toEqual({ opponent: "", outcome: "won" });
    expect(cards.duel[0].pointsAwarded).toBe(10);
  });

  it("a foreign insert on a duel assignment is still refused", async () => {
    const d = await makeDuel(await duelMission(), a.id, b.id);
    const { error } = await b.client
      .from("submissions")
      .insert({ assignment_id: d.a, submitted_by: b.id, photo_path: null });
    expect(error).not.toBeNull();
    expect(error?.message ?? "").not.toContain("duel_lost");
  });
});
