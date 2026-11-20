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

async function castVote(g: Guest, pollId: number, answer: string, pick: number | null = null): Promise<string> {
  const { data, error } = await g.client.rpc("cast_vote", { p_poll: pollId, p_answer: answer, p_pick: pick });
  if (error) throw error;
  return data as string;
}

async function pollById(pollId: number) {
  const { data, error } = await admin.from("polls").select("*").eq("id", pollId).single();
  if (error) throw error;
  return data!;
}

async function statusOf(assignmentId: number): Promise<string[]> {
  return (await submissionsOf(assignmentId)).map((s) => s.status as string);
}

async function notesOf(userId: string) {
  const { data, error } = await admin
    .from("notifications")
    .select("kind, title, body")
    .eq("user_id", userId)
    .order("id");
  if (error) throw error;
  return data!;
}

describe("vote closing", () => {
  let host: Guest;
  let anna: Guest;
  let bruno: Guest;
  let v1: Guest;
  let v2: Guest;
  let v3: Guest;
  beforeEach(async () => {
    await resetDb();
    const { error } = await admin
      .from("event_settings")
      .update({ phase: "missions", auto_approve: false })
      .eq("id", 1);
    if (error) throw error;
    host = await createGuest("host", { host: true });
    anna = await createGuest("anna");
    // Bruno serve solo come duellante: non presente, quindi mai votante.
    bruno = await createGuest("bruno", { checkedIn: false });
    v1 = await createGuest("uno");
    v2 = await createGuest("due");
    v3 = await createGuest("tre");
  });

  async function normalPoll(): Promise<{ asg: number; poll: number }> {
    const asg = await assign(await mission("individual"), { user_id: anna.id });
    expect(await startVote(anna, asg)).toBe("ok");
    const [p] = await pollFor(asg);
    return { asg, poll: p.id as number };
  }

  async function duelPoll() {
    const d = await makeDuel(await mission("duel"), anna.id, bruno.id);
    expect(await startVote(anna, d.a)).toBe("ok");
    const [p] = await pollFor(d.a);
    return { ...d, poll: p.id as number };
  }

  it("normal poll: yes, yes, no closes on the last answer and approves", async () => {
    const { asg, poll } = await normalPoll();
    expect(await castVote(v1, poll, "yes")).toBe("ok");
    expect(await castVote(v2, poll, "yes")).toBe("ok");
    expect((await pollById(poll)).closed_at).toBeNull();
    expect(await statusOf(asg)).toEqual(["voting"]);
    expect(await castVote(v3, poll, "no")).toBe("ok");

    const p = await pollById(poll);
    expect(p.closed_at).not.toBeNull();
    expect(p.count_a).toBe(2);
    expect(p.count_b).toBe(1);
    const [s] = await submissionsOf(asg);
    expect(s.status).toBe("approved");
    expect(s.reviewed_at).not.toBeNull();

    const notes = (await notesOf(anna.id)).filter((n) => n.kind === "submission_reviewed");
    expect(notes).toEqual([
      { kind: "submission_reviewed", title: "Il pubblico ha deciso: superata ✓", body: "Braccio di ferro" },
    ]);
    const { data: pts, error } = await anna.client.rpc("my_points");
    if (error) throw error;
    expect(pts).toBe(10);
  });

  it("normal poll: a majority of no rejects", async () => {
    const { asg, poll } = await normalPoll();
    await castVote(v1, poll, "no");
    await castVote(v2, poll, "no");
    await castVote(v3, poll, "yes");
    expect(await statusOf(asg)).toEqual(["rejected"]);
    const notes = (await notesOf(anna.id)).filter((n) => n.kind === "submission_reviewed");
    expect(notes.map((n) => n.title)).toEqual(["Il pubblico ha deciso: non superata"]);
  });

  it("normal poll tie (yes, no, skip) waits for the host and tells the involved", async () => {
    const { asg, poll } = await normalPoll();
    await castVote(v1, poll, "yes");
    await castVote(v2, poll, "no");
    await castVote(v3, poll, "skip");
    const p = await pollById(poll);
    expect(p.closed_at).not.toBeNull();
    expect([p.count_a, p.count_b]).toEqual([1, 1]);
    expect(await statusOf(asg)).toEqual(["pending"]);

    const { data, error } = await host.client.from("submissions").select("assignment_id").eq("status", "pending");
    if (error) throw error;
    expect(data!.map((r) => r.assignment_id)).toEqual([asg]);
    const notes = (await notesOf(anna.id)).filter((n) => n.kind === "submission_reviewed");
    expect(notes).toEqual([
      { kind: "submission_reviewed", title: "Pareggio", body: "Braccio di ferro – decide l'host" },
    ]);
  });

  it("host settling a normal tie (or no votes) uses the host texts, not the public ones", async () => {
    const { asg, poll } = await normalPoll();
    await castVote(v1, poll, "yes");
    await castVote(v2, poll, "no");
    await castVote(v3, poll, "skip");
    const { error } = await host.client.from("submissions").update({ status: "approved" }).eq("assignment_id", asg);
    if (error) throw error;

    const zero = await assign(await mission("individual", "Karaoke /votazione"), { user_id: anna.id });
    expect(await startVote(anna, zero)).toBe("ok");
    const [zp] = await pollFor(zero);
    const { error: uErr } = await admin
      .from("polls")
      .update({ closes_at: new Date(Date.now() - 1000).toISOString() })
      .eq("id", zp.id);
    if (uErr) throw uErr;
    await admin.rpc("close_due_polls");
    expect(await statusOf(zero)).toEqual(["pending"]);
    const { error: rErr } = await host.client.from("submissions").update({ status: "rejected" }).eq("assignment_id", zero);
    if (rErr) throw rErr;

    const notes = (await notesOf(anna.id)).filter((n) => n.kind === "submission_reviewed" && n.title !== "Pareggio");
    expect(notes).toEqual([
      { kind: "submission_reviewed", title: "Missione approvata ✓", body: "Braccio di ferro" },
      { kind: "submission_reviewed", title: "Missione non superata", body: "Karaoke" },
    ]);
  });

  it("duel: the most picked wins, points only to the winner, one result notice each", async () => {
    const d = await duelPoll();
    expect(await castVote(v1, d.poll, "pick", d.b)).toBe("ok");
    expect(await castVote(v2, d.poll, "pick", d.b)).toBe("ok");
    expect(await castVote(v3, d.poll, "pick", d.a)).toBe("ok");

    const p = await pollById(d.poll);
    expect([p.count_a, p.count_b]).toEqual([1, 2]);
    expect(await statusOf(d.b)).toEqual(["approved"]);
    expect(await statusOf(d.a)).toEqual(["rejected"]);

    const { data: dsA, error: e1 } = await anna.client.rpc("duel_status");
    if (e1) throw e1;
    const { data: dsB, error: e2 } = await bruno.client.rpc("duel_status");
    if (e2) throw e2;
    expect(dsA![0].outcome).toBe("lost");
    expect(dsB![0].outcome).toBe("won");

    const { data: lb, error: e3 } = await host.client.rpc("leaderboard");
    if (e3) throw e3;
    const pts = new Map(lb!.map((r: { user_id: string; points: number }) => [r.user_id, r.points]));
    expect(pts.get(bruno.id)).toBe(10);
    expect(pts.get(anna.id)).toBe(0);

    const result = (n: { kind: string }) => n.kind === "submission_reviewed" || n.kind === "duel";
    expect((await notesOf(bruno.id)).filter(result)).toEqual([
      { kind: "submission_reviewed", title: "Hai vinto il duello! 🏆", body: "Braccio di ferro" },
    ]);
    expect((await notesOf(anna.id)).filter(result)).toEqual([
      { kind: "submission_reviewed", title: "Duello perso", body: "Braccio di ferro" },
    ]);
  });

  it("duel tie: both wait, only the host decides", async () => {
    const d = await duelPoll();
    await castVote(v1, d.poll, "pick", d.a);
    await castVote(v2, d.poll, "pick", d.b);
    await castVote(v3, d.poll, "skip");
    expect(await statusOf(d.a)).toEqual(["pending"]);
    expect(await statusOf(d.b)).toEqual(["pending"]);
    for (const u of [anna, bruno]) {
      expect((await notesOf(u.id)).filter((n) => n.title === "Pareggio")).toHaveLength(1);
    }

    const { error: gErr } = await anna.client.rpc("decide_duel_vote", { p_poll: d.poll, p_winner: d.a });
    expect(gErr).not.toBeNull();
    expect(await statusOf(d.a)).toEqual(["pending"]);

    const { data: bad, error: bErr } = await host.client.rpc("decide_duel_vote", { p_poll: d.poll, p_winner: 999999 });
    if (bErr) throw bErr;
    expect(bad).toBe(false);

    const { data, error } = await host.client.rpc("decide_duel_vote", { p_poll: d.poll, p_winner: d.a });
    if (error) throw error;
    expect(data).toBe(true);
    expect(await statusOf(d.a)).toEqual(["approved"]);
    expect(await statusOf(d.b)).toEqual(["rejected"]);
    const [s] = await submissionsOf(d.a);
    expect(s.reviewed_at).not.toBeNull();

    const { data: again, error: aErr } = await host.client.rpc("decide_duel_vote", { p_poll: d.poll, p_winner: d.b });
    if (aErr) throw aErr;
    expect(again).toBe(false);
  });

  it("cast_vote refuses repeats, non-voters, invalid answers and expired polls", async () => {
    const { asg, poll } = await normalPoll();
    expect(await castVote(v1, poll, "yes")).toBe("ok");
    expect(await castVote(v1, poll, "no")).toBe("already");
    expect(await castVote(anna, poll, "yes")).toBe("not_voter");
    expect(await castVote(host, poll, "yes")).toBe("not_voter");
    expect(await castVote(v2, poll, "pick", asg)).toBe("invalid");
    expect(await castVote(v2, poll, "maybe")).toBe("invalid");

    const d = await duelPoll();
    expect(await castVote(v2, d.poll, "yes")).toBe("invalid");
    expect(await castVote(v2, d.poll, "pick", asg)).toBe("invalid");
    expect(await castVote(v2, d.poll, "pick")).toBe("invalid");

    const { error } = await admin
      .from("polls")
      .update({ closes_at: new Date(Date.now() - 1000).toISOString() })
      .eq("id", poll);
    if (error) throw error;
    expect(await castVote(v2, poll, "yes")).toBe("closed");
    const p = await pollById(poll);
    expect(p.closed_at).not.toBeNull();
    expect([p.count_a, p.count_b]).toEqual([1, 0]);
    expect(await statusOf(asg)).toEqual(["approved"]);
    expect(await castVote(v3, poll, "yes")).toBe("closed");
  });

  it("open_votes lists unanswered open polls with names and closes due ones lazily", async () => {
    const { data: g, error: gErr } = await admin.from("groups").insert({ name: "Rossi" }).select("id").single();
    if (gErr) throw gErr;
    const asg = await assign(await mission("individual", "Canta /votazione /persona-random"), {
      user_id: anna.id,
    });
    const { error: rErr } = await admin
      .from("assignments")
      .update({ random_person_id: bruno.id, random_group_id: g.id })
      .eq("id", asg);
    if (rErr) throw rErr;
    expect(await startVote(anna, asg)).toBe("ok");
    const [p] = await pollFor(asg);

    const { data, error } = await v1.client.rpc("open_votes");
    if (error) throw error;
    expect(data).toHaveLength(1);
    expect(data![0]).toMatchObject({
      poll_id: p.id,
      is_duel: false,
      mission_title: "Canta /votazione /persona-random",
      subject_name: "anna",
      a_assignment: asg,
      b_assignment: null,
      random_person_name: "bruno",
      random_group_name: "Rossi",
    });

    const { data: none } = await anna.client.rpc("open_votes");
    expect(none).toEqual([]);
    await castVote(v1, p.id as number, "yes");
    const { data: after } = await v1.client.rpc("open_votes");
    expect(after).toEqual([]);

    const { error: uErr } = await admin
      .from("polls")
      .update({ closes_at: new Date(Date.now() - 1000).toISOString() })
      .eq("id", p.id);
    if (uErr) throw uErr;
    const { data: late, error: lErr } = await v2.client.rpc("open_votes");
    if (lErr) throw lErr;
    expect(late).toEqual([]);
    expect((await pollById(p.id as number)).closed_at).not.toBeNull();
    expect(await statusOf(asg)).toEqual(["approved"]);
  });

  it("open_votes names a group by its team label and a duel by both players", async () => {
    const { data: g, error } = await admin.from("groups").insert({ name: null }).select("id").single();
    if (error) throw error;
    const { error: mErr } = await admin.from("group_members").insert({ group_id: g.id, user_id: anna.id });
    if (mErr) throw mErr;
    const gAsg = await assign(await mission("group"), { group_id: g.id as number });
    expect(await startVote(anna, gAsg)).toBe("ok");
    const d = await duelPoll();

    const { data, error: oErr } = await v1.client.rpc("open_votes");
    if (oErr) throw oErr;
    const byPoll = new Map(data!.map((r: { poll_id: number }) => [r.poll_id, r]));
    const [gp] = await pollFor(gAsg);
    expect(byPoll.get(gp.id)).toMatchObject({ is_duel: false, subject_name: `Squadra ${g.id}` });
    expect(byPoll.get(d.poll)).toMatchObject({
      is_duel: true,
      a_assignment: d.a,
      a_name: "anna",
      b_assignment: d.b,
      b_name: "bruno",
    });
  });

  it("zero eligible voters: ok, pending at once, no vote notification", async () => {
    const { error } = await admin
      .from("profiles")
      .update({ checked_in_at: null })
      .in("id", [bruno.id, v1.id, v2.id, v3.id]);
    if (error) throw error;
    const { asg, poll } = await normalPoll();
    expect(await statusOf(asg)).toEqual(["pending"]);
    expect((await pollById(poll)).closed_at).not.toBeNull();
    const { data, error: nErr } = await admin.from("notifications").select("id").eq("kind", "vote");
    if (nErr) throw nErr;
    expect(data).toEqual([]);
  });

  it("start_vote refuses an assignment not released yet", async () => {
    const asg = await assign(await mission("individual"), { user_id: anna.id });
    const { error } = await admin
      .from("assignments")
      .update({ released_at: new Date(Date.now() + 60_000).toISOString() })
      .eq("id", asg);
    if (error) throw error;
    expect(await startVote(anna, asg)).toBe("closed");
    expect(await submissionsOf(asg)).toHaveLength(0);
  });

  it("close_due_polls closes expired polls, even after the phase changed", async () => {
    const { asg, poll } = await normalPoll();
    await castVote(v1, poll, "yes");
    const { error: pErr } = await admin.from("event_settings").update({ phase: "arrival" }).eq("id", 1);
    if (pErr) throw pErr;
    const { data: zero, error: zErr } = await admin.rpc("close_due_polls");
    if (zErr) throw zErr;
    expect(zero).toBe(0);
    expect((await pollById(poll)).closed_at).toBeNull();

    const { error } = await admin
      .from("polls")
      .update({ closes_at: new Date(Date.now() - 1000).toISOString() })
      .eq("id", poll);
    if (error) throw error;
    const { data, error: cErr } = await admin.rpc("close_due_polls");
    if (cErr) throw cErr;
    expect(data).toBe(1);
    expect((await pollById(poll)).closed_at).not.toBeNull();
    expect(await statusOf(asg)).toEqual(["approved"]);

    const { error: gErr } = await anna.client.rpc("close_due_polls");
    expect(gErr).not.toBeNull();
  });

  it("no 5-minute reminder while the vote is open", async () => {
    const asg = await assign(await mission("individual"), { user_id: anna.id });
    const { error } = await admin
      .from("assignments")
      .update({
        released_at: new Date(Date.now() - 20 * 60_000).toISOString(),
        expires_at: new Date(Date.now() + 3 * 60_000).toISOString(),
      })
      .eq("id", asg);
    if (error) throw error;
    expect(await startVote(anna, asg)).toBe("ok");
    const { error: rErr } = await admin.rpc("send_expiry_reminders");
    if (rErr) throw rErr;
    expect((await notesOf(anna.id)).filter((n) => n.kind === "expiry_reminder")).toEqual([]);
  });

  it("reset_evening leaves no polls, voters or votes", async () => {
    const { poll } = await normalPoll();
    await castVote(v1, poll, "yes");
    const { error } = await admin.rpc("reset_evening");
    if (error) throw error;
    for (const t of ["polls", "poll_voters", "votes"]) {
      const { count, error: cErr } = await admin.from(t).select("*", { count: "exact", head: true });
      if (cErr) throw cErr;
      expect(count).toBe(0);
    }
  });
});
