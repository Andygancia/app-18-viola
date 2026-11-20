import { beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, releaseWholePlan, resetDb } from "./helpers";

type G = Awaited<ReturnType<typeof createGuest>>;

async function mission(fields: Record<string, unknown> = {}): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind: "individual", title: "Selfie con /persona-random", points: 10, ...fields })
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

async function drawn(id: number): Promise<string | null> {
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

async function team(members: string[]): Promise<number> {
  const { data, error } = await admin.from("groups").insert({ name: "Squadra" }).select("id").single();
  if (error) throw error;
  const m = await admin.from("group_members").insert(members.map((user_id) => ({ group_id: data.id, user_id })));
  if (m.error) throw m.error;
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

describe("/persona-random", () => {
  let a: G, b: G, c: G;
  beforeEach(async () => {
    await resetDb();
    await admin.from("missions").delete().gte("id", 0);
    await createGuest("host", { host: true });
    a = await createGuest("Anna");
  });

  it("draws a present guest other than the recipient", async () => {
    b = await createGuest("Bruno");
    c = await createGuest("Carla");
    const m = await mission();
    const id = await assign({ mission_id: m, user_id: a.id });
    expect([b.id, c.id]).toContain(await drawn(id));
  });

  it("also draws from a description token", async () => {
    b = await createGuest("Bruno");
    const m = await mission({ title: "Selfie", description: "Con /PERSONA-RANDOM" });
    expect(await drawn(await assign({ mission_id: m, user_id: a.id }))).toBe(b.id);
  });

  it("no candidates leaves null", async () => {
    const m = await mission();
    expect(await drawn(await assign({ mission_id: m, user_id: a.id }))).toBeNull();
  });

  it("missions without token are not drawn", async () => {
    await createGuest("Bruno");
    const m = await mission({ title: "Selfie" });
    expect(await drawn(await assign({ mission_id: m, user_id: a.id }))).toBeNull();
  });

  it("excludes disabled, hosts and not checked-in", async () => {
    const off = await createGuest("Spento");
    await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", off.id);
    await createGuest("Assente", { checkedIn: false });
    await createGuest("Host2", { host: true });
    const m = await mission();
    expect(await drawn(await assign({ mission_id: m, user_id: a.id }))).toBeNull();
  });

  it("team mission excludes team members", async () => {
    b = await createGuest("Bruno");
    c = await createGuest("Carla");
    const g = await team([a.id, b.id]);
    const m = await mission({ kind: "group" });
    expect(await drawn(await assign({ mission_id: m, group_id: g }))).toBe(c.id);
  });

  it("duel players are not drawn for each other", async () => {
    b = await createGuest("Bruno");
    c = await createGuest("Carla");
    await startPhase();
    for (let i = 0; i < 8; i++) {
      const m = await mission({ kind: "duel", title: `Sfida /persona-random ${i}` });
      const { error } = await admin.from("mission_plan").insert({
        mission_id: m,
        target: "duel",
        user_id: a.id,
        user2_id: b.id,
        planned_at: new Date(Date.now() - 60_000).toISOString(),
      });
      if (error) throw error;
      await releaseWholePlan();
      const { data } = await admin.from("assignments").select("user_id, random_person_id").eq("mission_id", m);
      expect(data).toHaveLength(2);
      for (const r of data!) expect(r.random_person_id).toBe(c.id);
    }
  });

  it("notification body is resolved with nickname or name", async () => {
    b = await createGuest("Bruno");
    await admin.from("profiles").update({ nickname: "Brunetto" }).eq("id", b.id);
    await startPhase();
    const m = await mission();
    await admin.from("mission_plan").insert({
      mission_id: m,
      target: "user",
      user_id: a.id,
      planned_at: new Date(Date.now() - 60_000).toISOString(),
    });
    await releaseWholePlan();
    expect(await bodies(a.id)).toEqual(["Selfie con Brunetto"]);
  });

  it("notification falls back when nobody is drawable", async () => {
    await startPhase();
    const m = await mission({ title: "Selfie con /Persona-Random e /persona-random" });
    await admin.from("mission_plan").insert({
      mission_id: m,
      target: "user",
      user_id: a.id,
      planned_at: new Date(Date.now() - 60_000).toISOString(),
    });
    await releaseWholePlan();
    expect(await bodies(a.id)).toEqual(["Selfie con una persona a caso e una persona a caso"]);
  });

  it("notification without token is unchanged", async () => {
    await createGuest("Bruno");
    await startPhase();
    const m = await mission({ title: "Balla" });
    await admin.from("mission_plan").insert({
      mission_id: m,
      target: "user",
      user_id: a.id,
      planned_at: new Date(Date.now() - 60_000).toISOString(),
    });
    await releaseWholePlan();
    expect(await bodies(a.id)).toEqual(["Balla"]);
  });

  it("shows backslashes in a nickname literally", async () => {
    b = await createGuest("Bruno");
    await admin.from("profiles").update({ nickname: "Ann\\1" }).eq("id", b.id);
    await startPhase();
    const m = await mission();
    await admin.from("mission_plan").insert({
      mission_id: m,
      target: "user",
      user_id: a.id,
      planned_at: new Date(Date.now() - 60_000).toISOString(),
    });
    await releaseWholePlan();
    expect(await bodies(a.id)).toEqual(["Selfie con Ann\\1"]);
  });

  it("specific mission notification carries the drawn name", async () => {
    b = await createGuest("Bruno");
    await startPhase();
    const m = await mission({ kind: "specific", target_user_id: a.id, title: "Bacia /persona-random" });
    await assign({ mission_id: m, user_id: a.id });
    const { data } = await admin
      .from("notifications")
      .select("body")
      .eq("user_id", a.id)
      .eq("kind", "specific_mission");
    expect(data!.map((r) => r.body)).toEqual(["Bacia Bruno"]);
  });

  it("deleting the drawn profile leaves random_person_id null", async () => {
    b = await createGuest("Bruno");
    const m = await mission();
    const id = await assign({ mission_id: m, user_id: a.id });
    expect(await drawn(id)).toBe(b.id);
    const { error } = await admin.from("profiles").delete().eq("id", b.id);
    if (error) throw error;
    expect(await drawn(id)).toBeNull();
  });

  it("a later notification for an older persona mission keeps its own drawn person", async () => {
    b = await createGuest("Bruno");
    const mA = await mission({ title: "Selfie A /persona-random" });
    await assign({ mission_id: mA, user_id: a.id });
    c = await createGuest("Carla");
    const mB = await mission({ title: "Abbraccia /persona-random" });
    await assign({ mission_id: mB, user_id: a.id });
    // Force different draws: A drew Bruno, B drew Carla.
    await admin.from("assignments").update({ random_person_id: b.id }).eq("mission_id", mA);
    await admin.from("assignments").update({ random_person_id: c.id }).eq("mission_id", mB);
    const { error } = await admin.rpc("notify_users", {
      p_user_ids: [a.id],
      p_kind: "wave_released",
      p_title: "Mancano 5 minuti",
      p_body: "Selfie A /persona-random",
    });
    if (error) throw error;
    expect(await bodies(a.id)).toEqual(["Selfie A Bruno"]);
  });
  it("a /votazione persona mission still resolves its own drawn person, without the token", async () => {
    b = await createGuest("Bruno");
    const mA = await mission({ title: "Selfie A /persona-random /votazione" });
    await assign({ mission_id: mA, user_id: a.id });
    c = await createGuest("Carla");
    const mB = await mission({ title: "Abbraccia /persona-random" });
    await assign({ mission_id: mB, user_id: a.id });
    await admin.from("assignments").update({ random_person_id: b.id }).eq("mission_id", mA);
    await admin.from("assignments").update({ random_person_id: c.id }).eq("mission_id", mB);
    const { error } = await admin.rpc("notify_users", {
      p_user_ids: [a.id],
      p_kind: "wave_released",
      p_title: "Mancano 5 minuti",
      p_body: "Selfie A /persona-random /votazione",
    });
    if (error) throw error;
    // The token is stripped after the persona lookup, which matches the raw mission title.
    expect(await bodies(a.id)).toEqual(["Selfie A Bruno"]);
  });
});
