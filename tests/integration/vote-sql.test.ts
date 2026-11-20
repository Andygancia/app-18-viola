import { beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, resetDb } from "./helpers";

type Guest = Awaited<ReturnType<typeof createGuest>>;

async function mission(
  kind: "individual" | "group" | "duel",
  title = "Braccio di ferro /votazione",
  extra: Record<string, unknown> = {},
): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind, title, points: 10, requires_photo: false, active: true, ...extra })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function assign(missionId: number, row: { user_id?: string; group_id?: number }): Promise<number> {
  const { data, error } = await admin
    .from("assignments")
    .insert({ mission_id: missionId, released_at: new Date().toISOString(), ...row })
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
    a: rows!.find((r) => r.user_id === aId)!.id as number,
    b: rows!.find((r) => r.user_id === bId)!.id as number,
  };
}

async function startVote(g: Guest, assignmentId: number): Promise<string> {
  const { data, error } = await g.client.rpc("start_vote", { p_assignment: assignmentId });
  if (error) throw error;
  return data as string;
}

async function pollFor(assignmentId: number) {
  const { data, error } = await admin.from("polls").select("*").eq("assignment_id", assignmentId);
  if (error) throw error;
  return data!;
}

async function votersOf(pollId: number): Promise<string[]> {
  const { data, error } = await admin.from("poll_voters").select("user_id").eq("poll_id", pollId);
  if (error) throw error;
  return data!.map((r) => r.user_id as string).sort();
}

async function submissionsOf(assignmentId: number) {
  const { data, error } = await admin.from("submissions").select("*").eq("assignment_id", assignmentId);
  if (error) throw error;
  return data!;
}

describe("vote sql", () => {
  let anna: Guest;
  let present: Guest;
  beforeEach(async () => {
    await resetDb();
    const { error } = await admin
      .from("event_settings")
      .update({ phase: "missions", auto_approve: false })
      .eq("id", 1);
    if (error) throw error;
    await createGuest("host", { host: true });
    anna = await createGuest("anna");
    present = await createGuest("paolo");
  });

  it("missions.vote follows the /votazione token, case-insensitive", async () => {
    const yes = await mission("individual", "Braccio di ferro /VOTAZIONE");
    const no = await mission("individual", "Braccio di ferro");
    const inDesc = await mission("individual", "Karaoke", { description: "canta /votazione" });
    const { data, error } = await admin.from("missions").select("id, vote").in("id", [yes, no, inDesc]);
    if (error) throw error;
    const byId = new Map(data!.map((r) => [r.id as number, r.vote as boolean]));
    expect(byId.get(yes)).toBe(true);
    expect(byId.get(no)).toBe(false);
    expect(byId.get(inDesc)).toBe(true);
  });

  it("start_vote opens a voting submission and a 2-minute poll for present guests only", async () => {
    const away = await createGuest("assente", { checkedIn: false });
    const boarded = await createGuest("partito");
    const { error: bErr } = await admin
      .from("profiles")
      .update({ back_boarded_at: new Date().toISOString() })
      .eq("id", boarded.id);
    if (bErr) throw bErr;

    const asg = await assign(await mission("individual"), { user_id: anna.id });
    expect(await startVote(anna, asg)).toBe("ok");

    const subs = await submissionsOf(asg);
    expect(subs).toHaveLength(1);
    expect(subs[0].status).toBe("voting");
    expect(subs[0].photo_path).toBeNull();
    expect(subs[0].reviewed_at).toBeNull();
    expect(subs[0].submitted_by).toBe(anna.id);

    const polls = await pollFor(asg);
    expect(polls).toHaveLength(1);
    const p = polls[0];
    expect(p.submission_id).toBe(subs[0].id);
    expect(p.other_assignment_id).toBeNull();
    expect(p.closed_at).toBeNull();
    const secs = (Date.parse(p.closes_at) - Date.parse(p.created_at)) / 1000;
    expect(secs).toBeGreaterThan(119);
    expect(secs).toBeLessThan(121);

    const voters = await votersOf(p.id as number);
    expect(voters).toEqual([present.id]);
    expect(voters).not.toContain(away.id);
    expect(voters).not.toContain(boarded.id);
  });

  it("group mission: no member of the group votes", async () => {
    const mate = await createGuest("compagno");
    const { data: g, error } = await admin.from("groups").insert({ name: "rossi" }).select("id").single();
    if (error) throw error;
    const { error: mErr } = await admin.from("group_members").insert([
      { group_id: g.id, user_id: anna.id },
      { group_id: g.id, user_id: mate.id },
    ]);
    if (mErr) throw mErr;
    const asg = await assign(await mission("group"), { group_id: g.id as number });
    expect(await startVote(mate, asg)).toBe("ok");
    const [p] = await pollFor(asg);
    expect(await votersOf(p.id as number)).toEqual([present.id]);
  });

  it("duel: one press opens the vote for both, the opponent cannot press again", async () => {
    const bruno = await createGuest("bruno");
    const d = await makeDuel(await mission("duel"), anna.id, bruno.id);
    expect(await startVote(anna, d.a)).toBe("ok");

    const subsA = await submissionsOf(d.a);
    const subsB = await submissionsOf(d.b);
    expect(subsA.map((s) => s.status)).toEqual(["voting"]);
    expect(subsB.map((s) => s.status)).toEqual(["voting"]);
    expect(subsA[0].submitted_by).toBe(anna.id);
    expect(subsB[0].submitted_by).toBe(bruno.id);

    const [p] = await pollFor(d.a);
    expect(p.other_assignment_id).toBe(d.b);
    expect(p.submission_id).toBe(subsA[0].id);
    expect(await votersOf(p.id as number)).toEqual([present.id]);

    expect(await startVote(bruno, d.b)).toBe("already");
    expect(await pollFor(d.b)).toHaveLength(0);
  });

  it("no second attempt: pressing again, even after a rejection, returns already", async () => {
    const asg = await assign(await mission("individual"), { user_id: anna.id });
    expect(await startVote(anna, asg)).toBe("ok");
    expect(await startVote(anna, asg)).toBe("already");
    const [s] = await submissionsOf(asg);
    const { error } = await admin.from("submissions").update({ status: "rejected" }).eq("id", s.id);
    if (error) throw error;
    expect(await startVote(anna, asg)).toBe("already");
    expect(await pollFor(asg)).toHaveLength(1);
  });

  it("a guest cannot insert a proof directly on a vote mission", async () => {
    const asg = await assign(await mission("individual"), { user_id: anna.id });
    const { error } = await anna.client
      .from("submissions")
      .insert({ assignment_id: asg, submitted_by: anna.id, photo_path: null });
    expect(error?.message).toContain("vote_mission");
  });

  it("refuses other guests' assignments, closed phases, non-vote, inactive and expired missions", async () => {
    const asg = await assign(await mission("individual"), { user_id: anna.id });
    expect(await startVote(present, asg)).toBe("not_yours");
    expect(await startVote(present, 999999)).toBe("not_yours");

    const plain = await assign(await mission("individual", "Normale"), { user_id: anna.id });
    expect(await startVote(anna, plain)).toBe("not_vote");

    const off = await assign(await mission("individual", "Spenta /votazione", { active: false }), {
      user_id: anna.id,
    });
    expect(await startVote(anna, off)).toBe("inactive");

    const late = await assign(await mission("individual", "Tardi /votazione"), { user_id: anna.id });
    const { error: eErr } = await admin
      .from("assignments")
      .update({ expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", late);
    if (eErr) throw eErr;
    expect(await startVote(anna, late)).toBe("expired");

    const { error } = await admin.from("event_settings").update({ phase: "arrival" }).eq("id", 1);
    if (error) throw error;
    expect(await startVote(anna, asg)).toBe("closed");
    expect(await submissionsOf(asg)).toHaveLength(0);
  });

  it("each voter gets one vote notification", async () => {
    const other = await createGuest("olga");
    const asg = await assign(await mission("individual"), { user_id: anna.id });
    expect(await startVote(anna, asg)).toBe("ok");
    const { data, error } = await admin.from("notifications").select("user_id, kind, title, body").eq("kind", "vote");
    if (error) throw error;
    expect(data!.map((n) => n.user_id).sort()).toEqual([present.id, other.id].sort());
    expect(data![0].title).toBe("Votazione!");
    expect(data![0].body).toBe("Braccio di ferro");
  });

  it("with no voter the poll closes at once and the proof waits for the host", async () => {
    const { error: dErr } = await admin.from("profiles").update({ checked_in_at: null }).eq("id", present.id);
    if (dErr) throw dErr;
    const asg = await assign(await mission("individual"), { user_id: anna.id });
    expect(await startVote(anna, asg)).toBe("ok");
    const [p] = await pollFor(asg);
    expect(p.closed_at).not.toBeNull();
    expect((await submissionsOf(asg)).map((s) => s.status)).toEqual(["pending"]);
  });

  it("non-vote missions still follow auto_approve", async () => {
    const auto = await assign(await mission("individual", "Auto", { auto_approve: true }), { user_id: anna.id });
    const manual = await assign(await mission("individual", "Manuale"), { user_id: anna.id });
    for (const [asg, expected] of [
      [auto, "approved"],
      [manual, "pending"],
    ] as const) {
      const { data, error } = await anna.client
        .from("submissions")
        .insert({ assignment_id: asg, submitted_by: anna.id, photo_path: null })
        .select("status")
        .single();
      if (error) throw error;
      expect(data.status).toBe(expected);
    }
  });
});
