import { beforeEach, describe, expect, it } from "vitest";
import { flattenMissions } from "@/lib/missions/active";
import { loadMissions } from "@/lib/missions/load";
import { admin, createGuest, resetDb } from "./helpers";

async function insert<T = { id: number }>(table: string, row: Record<string, unknown>): Promise<T> {
  const { data, error } = await admin.from(table).insert(row).select("id").single();
  if (error) throw error;
  return data as T;
}

describe("loadMissions", () => {
  beforeEach(resetDb);

  it("duel cards carry opponent and outcome", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    const m = await insert("missions", { kind: "duel", title: "duello", points: 10, requires_photo: false });
    const duel = await insert("duels", { mission_id: m.id });
    const now = new Date().toISOString();
    const { data: rows, error } = await admin
      .from("assignments")
      .insert([
        { mission_id: m.id, user_id: a.id, duel_id: duel.id, released_at: now },
        { mission_id: m.id, user_id: b.id, duel_id: duel.id, released_at: now },
      ])
      .select("id, user_id");
    if (error) throw error;
    const aId = rows!.find((r) => r.user_id === a.id)!.id as number;
    const bId = rows!.find((r) => r.user_id === b.id)!.id as number;
    const { error: pErr } = await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    if (pErr) throw pErr;

    const open = await loadMissions(a.client, a.id);
    expect(open.duel[0].duel?.outcome).toBe("open");

    const { error: sErr } = await a.client
      .from("submissions")
      .insert({ assignment_id: aId, submitted_by: a.id, photo_path: null });
    if (sErr) throw sErr;

    const forA = await loadMissions(a.client, a.id);
    expect(forA.duel).toHaveLength(1);
    expect(forA.duel[0].duel!.outcome).toBe("won");
    expect(forA.duel[0].duel!.opponent).not.toBe("");
    expect(forA.duel[0].pointsAwarded).toBe(10);
    const forB = await loadMissions(b.client, b.id);
    expect(forB.duel[0].assignmentId).toBe(bId);
    expect(forB.duel[0].duel!.outcome).toBe("lost");
    expect(forB.duel[0].duel!.opponent).not.toBe("");
    expect(forB.duel[0].pointsAwarded).toBe(0);
    // The service role gets every duel_status row but only the loaded user's cards.
    const forAdmin = await loadMissions(admin, b.id);
    expect(forAdmin.duel.map((c) => c.assignmentId)).toEqual([bId]);
    expect(forAdmin.duel[0].duel?.outcome).toBe("lost");
  });

  it("exposes requiresText on mission cards", async () => {
    const a = await createGuest("anna");
    const t = await insert("missions", { kind: "individual", title: "Scrivi", points: 5, requires_photo: false, requires_text: true });
    const p = await insert("missions", { kind: "individual", title: "Foto", points: 5, requires_photo: true });
    const now = new Date().toISOString();
    const { error } = await admin.from("assignments").insert([
      { mission_id: t.id, user_id: a.id, released_at: now },
      { mission_id: p.id, user_id: a.id, released_at: now },
    ]);
    if (error) throw error;
    const { error: pErr } = await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    if (pErr) throw pErr;
    const cards = (await loadMissions(a.client, a.id)).individual;
    expect(cards.find((c) => c.title === "Scrivi")?.requiresText).toBe(true);
    expect(cards.find((c) => c.title === "Foto")?.requiresText).toBe(false);
  });

  it("exposes difficulty on mission cards", async () => {
    const a = await createGuest("anna");
    const h = await insert("missions", { kind: "individual", title: "Dura", points: 5, requires_photo: true, difficulty: 3 });
    const e = await insert("missions", { kind: "individual", title: "Base", points: 5, requires_photo: true });
    const now = new Date().toISOString();
    const { error } = await admin.from("assignments").insert([
      { mission_id: h.id, user_id: a.id, released_at: now },
      { mission_id: e.id, user_id: a.id, released_at: now },
    ]);
    if (error) throw error;
    const { error: pErr } = await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    if (pErr) throw pErr;
    const cards = (await loadMissions(a.client, a.id)).individual;
    expect(cards.find((c) => c.title === "Dura")?.difficulty).toBe(3);
    expect(cards.find((c) => c.title === "Base")?.difficulty).toBe(1);
  });

  it("resolves /persona-random to the drawn person's public name, readable by a guest", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    await admin.from("profiles").update({ nickname: "Brunetto" }).eq("id", b.id);
    const m = await insert("missions", {
      kind: "individual",
      title: "Selfie con /persona-random",
      description: "Trova /Persona-Random",
      points: 5,
      requires_photo: false,
    });
    const now = new Date().toISOString();
    const { error } = await admin.from("assignments").insert({ mission_id: m.id, user_id: a.id, released_at: now });
    if (error) throw error;
    const { error: pErr } = await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    if (pErr) throw pErr;

    const card = (await loadMissions(a.client, a.id)).individual[0];
    expect(card.title).toBe("Selfie con Brunetto");
    expect(card.description).toBe("Trova Brunetto");
    expect(card.title).not.toContain("/persona-random");
  });

  it("resolves /squadra-random to the drawn team's name (or Squadra <id> when unnamed)", async () => {
    const a = await createGuest("anna");
    const named = await insert("groups", { name: "Alfa" });
    const unnamed = await insert("groups", { name: null });
    // The guest is NOT a member of the drawn teams: RLS must still expose the drawn team's name.
    const m = await insert("missions", {
      kind: "individual",
      title: "Sfida /squadra-random",
      description: "Batti /Squadra-Random",
      points: 5,
      requires_photo: false,
    });
    const now = new Date().toISOString();
    const rows = [
      { mission_id: m.id, user_id: a.id, released_at: now, random_group_id: named.id },
    ];
    const { error } = await admin.from("assignments").insert(rows);
    if (error) throw error;
    const { error: pErr } = await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    if (pErr) throw pErr;

    let card = (await loadMissions(a.client, a.id)).individual[0];
    expect(card.title).toBe("Sfida Alfa");
    expect(card.description).toBe("Batti Alfa");

    const { error: uErr } = await admin.from("assignments").update({ random_group_id: unnamed.id }).eq("mission_id", m.id);
    if (uErr) throw uErr;
    card = (await loadMissions(a.client, a.id)).individual[0];
    expect(card.title).toBe(`Sfida Squadra ${unnamed.id}`);
  });

  it("a guest cannot read a team that is not drawn for them", async () => {
    const a = await createGuest("anna");
    const drawn = await insert("groups", { name: "Alfa" });
    const other = await insert("groups", { name: "Omega" });
    const m = await insert("missions", { kind: "individual", title: "Sfida /squadra-random", points: 5, requires_photo: false });
    const { error } = await admin
      .from("assignments")
      .insert({ mission_id: m.id, user_id: a.id, released_at: new Date().toISOString(), random_group_id: drawn.id });
    if (error) throw error;
    const { error: pErr } = await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    if (pErr) throw pErr;
    const { data } = await a.client.from("groups").select("id").in("id", [drawn.id, other.id]);
    expect(data!.map((r) => r.id)).toEqual([drawn.id]);
  });

  it("returns only the caller's own and own-team missions, also for a host", async () => {
    const host = await createGuest("host", { host: true });
    const g1 = await createGuest("anna");
    const g2 = await createGuest("bruno");
    const g3 = await createGuest("carla");

    const teamA = await insert("groups", { name: "Alfa" });
    const teamB = await insert("groups", { name: "Beta" });
    for (const [user, group] of [
      [g1.id, teamA.id],
      [g2.id, teamA.id],
      [g3.id, teamB.id],
    ] as const) {
      const { error } = await admin.from("group_members").insert({ user_id: user, group_id: group });
      if (error) throw error;
    }

    const solo = await insert("missions", { kind: "individual", title: "Solo", points: 10 });
    const secret = await insert("missions", { kind: "specific", title: "Segreta", points: 20, target_user_id: g1.id });
    const team = await insert("missions", { kind: "group", title: "Squadra", points: 30 });

    const a1 = await insert("assignments", { mission_id: solo.id, user_id: g1.id });
    await insert("assignments", { mission_id: solo.id, user_id: g2.id });
    await insert("assignments", { mission_id: solo.id, user_id: g3.id });
    const a1s = await insert("assignments", { mission_id: secret.id, user_id: g1.id });
    const aTeamA = await insert("assignments", { mission_id: team.id, group_id: teamA.id });
    await insert("assignments", { mission_id: team.id, group_id: teamB.id });

    const { error } = await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    if (error) throw error;

    const forHost = await loadMissions(host.client, host.id);
    expect(flattenMissions(forHost)).toEqual([]);
    expect(forHost.teammates).toEqual([]);
    expect(forHost.teamName).toBeNull();

    const forG1 = await loadMissions(g1.client, g1.id);
    expect(flattenMissions(forG1).map((m) => m.assignmentId).sort((a, b) => a - b)).toEqual(
      [a1.id, a1s.id, aTeamA.id].sort((a, b) => a - b),
    );
    expect(forG1.teamName).toBe("Alfa");
    expect(forG1.teammates).toHaveLength(1);
  });
});
