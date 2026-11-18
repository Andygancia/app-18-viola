import { beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, releaseWholePlan, resetDb } from "./helpers";

type G = Awaited<ReturnType<typeof createGuest>>;

async function mission(fields: Record<string, unknown> = {}): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind: "individual", title: "Sfida /squadra-random", points: 10, ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function assign(fields: Record<string, unknown>): Promise<number> {
  const { data, error } = await admin.from("assignments").insert(fields).select("id").single();
  if (error) throw error;
  return data.id as number;
}

async function drawn(id: number): Promise<number | null> {
  const { data, error } = await admin.from("assignments").select("random_group_id").eq("id", id).single();
  if (error) throw error;
  return data.random_group_id as number | null;
}

async function drawnPerson(id: number): Promise<string | null> {
  const { data, error } = await admin.from("assignments").select("random_person_id").eq("id", id).single();
  if (error) throw error;
  return data.random_person_id as string | null;
}

async function bodies(userId: string): Promise<string[]> {
  const { data, error } = await admin
    .from("notifications")
    .select("body")
    .eq("user_id", userId)
    .eq("kind", "wave_released")
    .order("id");
  if (error) throw error;
  return data.map((r) => r.body as string);
}

async function team(members: string[], name: string | null = "Squadra"): Promise<number> {
  const { data, error } = await admin.from("groups").insert({ name }).select("id").single();
  if (error) throw error;
  if (members.length) {
    const m = await admin.from("group_members").insert(members.map((user_id) => ({ group_id: data.id, user_id })));
    if (m.error) throw m.error;
  }
  return data.id as number;
}

async function startPhase() {
  const { error } = await admin
    .from("event_settings")
    .update({
      plan_window_start: new Date(Date.now() - 3 * 3600_000).toISOString(),
      plan_window_end: new Date(Date.now() + 3600_000).toISOString(),
      plan_generated_at: new Date().toISOString(),
      phase: "missions",
    })
    .eq("id", 1);
  if (error) throw error;
}

async function releaseFor(userId: string, m: number) {
  await startPhase();
  const { error } = await admin.from("mission_plan").insert({
    mission_id: m,
    target: "user",
    user_id: userId,
    planned_at: new Date(Date.now() - 60_000).toISOString(),
  });
  if (error) throw error;
  await releaseWholePlan();
}

describe("/squadra-random", () => {
  let a: G, b: G, c: G, d: G;
  beforeEach(async () => {
    await resetDb();
    await admin.from("missions").delete().gte("id", 0);
    await createGuest("host", { host: true });
    a = await createGuest("Anna");
    b = await createGuest("Bruno");
    c = await createGuest("Carla");
  });

  it("draws a team other than the recipient's", async () => {
    const ga = await team([a.id]);
    const gb = await team([b.id]);
    const gc = await team([c.id]);
    const m = await mission();
    const id = await assign({ mission_id: m, user_id: a.id });
    expect([gb, gc]).toContain(await drawn(id));
    expect(await drawn(id)).not.toBe(ga);
  });

  it("also draws from a description token", async () => {
    await team([a.id]);
    const gb = await team([b.id]);
    const m = await mission({ title: "Sfida", description: "Contro /SQUADRA-RANDOM" });
    expect(await drawn(await assign({ mission_id: m, user_id: a.id }))).toBe(gb);
  });

  it("team mission excludes own team", async () => {
    const ga = await team([a.id, b.id]);
    const gc = await team([c.id]);
    const m = await mission({ kind: "group" });
    const id = await assign({ mission_id: m, group_id: ga });
    expect(await drawn(id)).toBe(gc);
  });

  it("no teams leaves null", async () => {
    await team([a.id]);
    const m = await mission();
    expect(await drawn(await assign({ mission_id: m, user_id: a.id }))).toBeNull();
  });

  it("team with no present members is not drawn", async () => {
    await team([a.id]);
    const absent = await createGuest("Assente", { checkedIn: false });
    await team([absent.id]);
    await team([]);
    const m = await mission();
    expect(await drawn(await assign({ mission_id: m, user_id: a.id }))).toBeNull();
  });

  it("duel excludes both players' teams", async () => {
    d = await createGuest("Dario");
    const ga = await team([a.id]);
    const gb = await team([b.id]);
    const gc = await team([c.id]);
    const gd = await team([d.id]);
    await startPhase();
    for (let i = 0; i < 8; i++) {
      const m = await mission({ kind: "duel", title: `Sfida /squadra-random ${i}` });
      const { error } = await admin.from("mission_plan").insert({
        mission_id: m,
        target: "duel",
        user_id: a.id,
        user2_id: b.id,
        planned_at: new Date(Date.now() - 60_000).toISOString(),
      });
      if (error) throw error;
      await releaseWholePlan();
      const { data } = await admin.from("assignments").select("random_group_id").eq("mission_id", m);
      expect(data).toHaveLength(2);
      for (const r of data!) {
        expect([gc, gd]).toContain(r.random_group_id);
        expect([ga, gb]).not.toContain(r.random_group_id);
      }
    }
  });

  it("both tokens in one mission draw both", async () => {
    const ga = await team([a.id]);
    const gb = await team([b.id]);
    const m = await mission({ title: "/persona-random sfida /squadra-random" });
    const id = await assign({ mission_id: m, user_id: a.id });
    expect(await drawn(id)).toBe(gb);
    expect(await drawn(id)).not.toBe(ga);
    expect([b.id, c.id]).toContain(await drawnPerson(id));
  });

  it("persona-only mission draws no team", async () => {
    await team([a.id]);
    await team([b.id]);
    const m = await mission({ title: "Selfie con /persona-random" });
    const id = await assign({ mission_id: m, user_id: a.id });
    expect(await drawn(id)).toBeNull();
    expect(await drawnPerson(id)).not.toBeNull();
  });

  it("notification body resolves team name", async () => {
    await team([a.id]);
    await team([b.id], "Le Tigri");
    const m = await mission({ title: "Sfida /squadra-random e /Squadra-Random" });
    await releaseFor(a.id, m);
    expect(await bodies(a.id)).toEqual(["Sfida Le Tigri e Le Tigri"]);
  });

  it("notification resolves both tokens", async () => {
    await team([a.id]);
    await team([b.id], "Le Tigri");
    const m = await mission({ title: "/persona-random vs /squadra-random" });
    await releaseFor(a.id, m);
    const body = (await bodies(a.id))[0];
    expect(body).toMatch(/^(Bruno|Carla) vs Le Tigri$/);
  });

  it("notification falls back when no team is drawable", async () => {
    const m = await mission({ title: "Sfida /squadra-random" });
    await releaseFor(a.id, m);
    expect(await bodies(a.id)).toEqual(["Sfida una squadra a caso"]);
  });

  it("unnamed team shows Squadra <id>", async () => {
    await team([a.id]);
    const gb = await team([b.id], "");
    const m = await mission({ title: "Sfida /squadra-random" });
    await releaseFor(a.id, m);
    expect(await bodies(a.id)).toEqual([`Sfida Squadra ${gb}`]);
  });

  it("shows backslashes in a team name literally", async () => {
    await team([a.id]);
    await team([b.id], "Team\\1");
    const m = await mission({ title: "Sfida /squadra-random" });
    await releaseFor(a.id, m);
    expect(await bodies(a.id)).toEqual(["Sfida Team\\1"]);
  });

  it("missions without token are unchanged", async () => {
    await team([a.id]);
    await team([b.id]);
    const m = await mission({ title: "Balla" });
    await releaseFor(a.id, m);
    expect(await bodies(a.id)).toEqual(["Balla"]);
    const { data } = await admin.from("assignments").select("random_group_id").eq("mission_id", m);
    expect(data).toEqual([{ random_group_id: null }]);
  });

  it("deleting the drawn team leaves random_group_id null", async () => {
    await team([a.id]);
    const gb = await team([b.id]);
    const m = await mission();
    const id = await assign({ mission_id: m, user_id: a.id });
    expect(await drawn(id)).toBe(gb);
    const { error } = await admin.from("groups").delete().eq("id", gb);
    if (error) throw error;
    expect(await drawn(id)).toBeNull();
  });
});
