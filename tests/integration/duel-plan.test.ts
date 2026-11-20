import { beforeEach, describe, expect, it } from "vitest";
import { setMissionAudienceCore } from "@/lib/missions/audience";
import { admin, createGuest, releaseWholePlan, resetDb } from "./helpers";

type G = Awaited<ReturnType<typeof createGuest>>;

async function mission(fields: Record<string, unknown> = {}): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind: "duel", title: "Sfida", points: 10, ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function planRow(fields: Record<string, unknown>): Promise<number> {
  const { data, error } = await admin
    .from("mission_plan")
    .insert({ target: "duel", planned_at: new Date(Date.now() - 60_000).toISOString(), ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function row(id: number) {
  const { data, error } = await admin.from("mission_plan").select("*").eq("id", id).single();
  if (error) throw error;
  return data as { status: string; user_id: string | null; user2_id: string | null };
}

async function assigns(missionId: number) {
  const { data, error } = await admin
    .from("assignments")
    .select("user_id, duel_id")
    .eq("mission_id", missionId);
  if (error) throw error;
  return data as { user_id: string; duel_id: number | null }[];
}

async function setWindow(end: Date) {
  const { error } = await admin
    .from("event_settings")
    .update({
      plan_window_start: new Date(end.getTime() - 3 * 3600_000).toISOString(),
      plan_window_end: end.toISOString(),
      plan_generated_at: new Date().toISOString(),
      phase: "missions",
    })
    .eq("id", 1);
  if (error) throw error;
}

async function checkOut(...ids: string[]) {
  const { error } = await admin.from("profiles").update({ checked_in_at: null }).in("id", ids);
  if (error) throw error;
}

const future = () => new Date(Date.now() + 3600_000);

describe("duel plan release", () => {
  let a: G, b: G, c: G;
  beforeEach(async () => {
    await resetDb();
    await admin.from("missions").delete().gte("id", 0);
    await createGuest("host", { host: true });
    a = await createGuest("Anna");
    b = await createGuest("Bruno");
    c = await createGuest("Carla");
  });

  it("a duel row releases a linked pair to both", async () => {
    await setWindow(future());
    const m = await mission();
    const id = await planRow({ mission_id: m, user_id: a.id, user2_id: b.id });
    expect(await releaseWholePlan()).toBe(2);
    const rows = await assigns(m);
    expect(rows.map((r) => r.user_id).sort()).toEqual([a.id, b.id].sort());
    expect(rows[0].duel_id).not.toBeNull();
    expect(rows[0].duel_id).toBe(rows[1].duel_id);
    expect((await row(id)).status).toBe("released");
    const { data } = await admin
      .from("notifications")
      .select("user_id, kind, title, body, url")
      .eq("title", "Nuovo duello!");
    const byUser = new Map(data!.map((n) => [n.user_id, n]));
    expect(byUser.get(a.id)).toMatchObject({ kind: "wave_released", body: "Contro Bruno: Sfida", url: "/missioni" });
    expect(byUser.get(b.id)?.body).toBe("Contro Anna: Sfida");
  });

  it("a /votazione duel notice does not show the token", async () => {
    await setWindow(future());
    const m = await mission({ title: "Sfida /votazione" });
    await planRow({ mission_id: m, user_id: a.id, user2_id: b.id });
    expect(await releaseWholePlan()).toBe(2);
    const { data } = await admin.from("notifications").select("user_id, title, body").eq("title", "Nuovo duello!");
    const byUser = new Map(data!.map((n) => [n.user_id, n.body]));
    expect(byUser.get(a.id)).toBe("Contro Bruno: Sfida");
    expect(byUser.get(b.id)).toBe("Contro Anna: Sfida");
  });

  it("absent duellist is replaced by a present guest", async () => {
    await setWindow(future());
    await checkOut(b.id);
    const m = await mission();
    const id = await planRow({ mission_id: m, user_id: a.id, user2_id: b.id });
    expect(await releaseWholePlan()).toBe(2);
    const users = (await assigns(m)).map((r) => r.user_id).sort();
    expect(users).toEqual([a.id, c.id].sort());
    const r = await row(id);
    expect(r.user_id).toBe(a.id);
    expect(r.user2_id).toBe(c.id);
  });

  it("duel row with nobody to replace waits, then is cancelled after the window", async () => {
    await setWindow(future());
    await checkOut(b.id, c.id);
    const m = await mission();
    const id = await planRow({ mission_id: m, user_id: a.id, user2_id: b.id });
    expect(await releaseWholePlan()).toBe(0);
    expect((await row(id)).status).toBe("waiting");
    await setWindow(new Date(Date.now() - 60_000));
    expect(await releaseWholePlan()).toBe(0);
    expect((await row(id)).status).toBe("cancelled");
    expect(await assigns(m)).toHaveLength(0);
  });

  it("random duel row creates N pairs", async () => {
    await setWindow(future());
    await createGuest("Dino");
    await createGuest("Elsa");
    const m = await mission();
    await planRow({ mission_id: m, target: "random", random_count: 2 });
    expect(await releaseWholePlan()).toBe(4);
    const rows = await assigns(m);
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map((r) => r.duel_id)).size).toBe(2);
  });

  it("all pairs every present guest, odd one out", async () => {
    await setWindow(future());
    await createGuest("Dino");
    await createGuest("Elsa");
    const m = await mission();
    await planRow({ mission_id: m, target: "all" });
    expect(await releaseWholePlan()).toBe(4);
    const rows = await assigns(m);
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map((r) => r.duel_id)).size).toBe(2);
    const { count } = await admin
      .from("profiles")
      .select("*", { count: "exact", head: true })
      .eq("role", "guest")
      .eq("is_host", false)
      .not("checked_in_at", "is", null);
    expect(count).toBe(5);
  });

  it("only-audience duel waits for its listed people", async () => {
    await setWindow(future());
    await checkOut(b.id);
    const m = await mission({ audience: "only" });
    await admin.from("mission_audience").insert([
      { mission_id: m, user_id: a.id },
      { mission_id: m, user_id: b.id },
    ]);
    const id = await planRow({ mission_id: m, user_id: a.id, user2_id: b.id });
    expect(await releaseWholePlan()).toBe(0);
    expect((await row(id)).status).toBe("waiting");
    expect(await assigns(m)).toHaveLength(0);
  });

  it("a duel row for a non-duel mission is cancelled", async () => {
    await setWindow(future());
    const m = await mission({ kind: "individual" });
    const id = await planRow({ mission_id: m, user_id: a.id, user2_id: b.id });
    expect(await releaseWholePlan()).toBe(0);
    expect((await row(id)).status).toBe("cancelled");
  });
});

describe("duel audience", () => {
  it("the host can save an audience on a duel mission", async () => {
    await resetDb();
    await admin.from("missions").delete().gte("id", 0);
    const host = await createGuest("host", { host: true });
    const a = await createGuest("Anna");
    const b = await createGuest("Bruno");
    const m = await mission();
    expect(await setMissionAudienceCore(host.client, { missionId: m, audience: "only", userIds: [a.id, b.id] })).toEqual({ ok: true });
    const { data, error } = await admin.from("mission_audience").select("user_id").eq("mission_id", m);
    if (error) throw error;
    expect(data!.map((r) => r.user_id as string).sort()).toEqual([a.id, b.id].sort());
  });
});
