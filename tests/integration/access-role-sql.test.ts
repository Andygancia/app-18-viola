import { beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, resetDb } from "./helpers";

type G = Awaited<ReturnType<typeof createGuest>>;

// createGuestCore does not know `role` yet: access users are made via the admin client.
async function accessUser(name: string): Promise<G> {
  const g = await createGuest(name);
  const { error } = await admin.from("profiles").update({ role: "access" }).eq("id", g.id);
  if (error) throw error;
  return g;
}

async function setPhase(phase: string) {
  const { error } = await admin.from("event_settings").update({ phase }).eq("id", 1);
  if (error) throw error;
}

async function insertOne(table: string, row: Record<string, unknown>): Promise<number> {
  const { data, error } = await admin.from(table).insert(row).select("id").single();
  if (error) throw error;
  return data.id as number;
}

describe("access role sql", () => {
  beforeEach(resetDb);

  it("leaderboard excludes access users", async () => {
    const host = await createGuest("host", { host: true });
    const a = await createGuest("anna");
    const x = await accessUser("xavier");
    const { data, error } = await host.client.rpc("leaderboard");
    expect(error).toBeNull();
    const ids = (data as { user_id: string }[]).map((r) => r.user_id);
    expect(ids).toEqual([a.id]);
    expect(ids).not.toContain(x.id);
  });

  it("release_wave gives nothing to an access user", async () => {
    const a = await createGuest("anna");
    // checked_in_at is set (createGuest default): the role alone must exclude them.
    const x = await accessUser("xavier");
    const { data: xp } = await admin.from("profiles").select("checked_in_at").eq("id", x.id).single();
    expect(xp!.checked_in_at).not.toBeNull();
    await setPhase("missions");
    const w = await insertOne("waves", { name: "Ondata" });
    const all = await insertOne("missions", { kind: "individual", title: "m", points: 10, wave_id: w });
    const only = await insertOne("missions", {
      kind: "individual", title: "o", points: 10, wave_id: w, audience: "only",
    });
    // Inserted directly, bypassing set_mission_audience, to test release_wave's own filter.
    const { error: aErr } = await admin
      .from("mission_audience")
      .insert([{ mission_id: only, user_id: a.id }, { mission_id: only, user_id: x.id }]);
    if (aErr) throw aErr;
    const { error } = await admin.rpc("release_wave", { p_wave_id: w });
    expect(error).toBeNull();
    const { data: rows } = await admin
      .from("assignments")
      .select("mission_id, user_id")
      .in("mission_id", [all, only]);
    expect(rows!.filter((r) => r.user_id === x.id)).toEqual([]);
    expect(rows!.filter((r) => r.user_id === a.id)).toHaveLength(2);
    const { data: notes } = await admin.from("notifications").select("user_id").eq("user_id", x.id);
    expect(notes).toEqual([]);
  });

  it("notify_users skips access users", async () => {
    const a = await createGuest("anna");
    const x = await accessUser("xavier");
    const { data, error } = await admin.rpc("notify_users", {
      p_user_ids: [a.id, x.id], p_kind: "wave_released", p_title: "t", p_body: "b",
    });
    expect(error).toBeNull();
    expect(data).toBe(1);
    const { data: rows } = await admin.from("notifications").select("user_id");
    expect(rows!.map((r) => r.user_id)).toEqual([a.id]);
  });

  it("phase notification skips access users", async () => {
    const a = await createGuest("anna");
    await accessUser("xavier");
    await setPhase("missions");
    const { data: rows } = await admin
      .from("notifications")
      .select("user_id")
      .eq("kind", "missions_started");
    expect(rows!.map((r) => r.user_id)).toEqual([a.id]);
  });

  it("set_mission_audience ignores access user ids", async () => {
    const host = await createGuest("host", { host: true });
    const a = await createGuest("anna");
    const x = await accessUser("xavier");
    const m = await insertOne("missions", { kind: "individual", title: "m", points: 10 });
    const { data, error } = await host.client.rpc("set_mission_audience", {
      p_mission_id: m, p_audience: "only", p_user_ids: [a.id, x.id],
    });
    expect(error).toBeNull();
    expect(data).toBe(true);
    const { data: rows } = await admin.from("mission_audience").select("user_id").eq("mission_id", m);
    expect(rows!.map((r) => r.user_id)).toEqual([a.id]);
  });

  it("guest can read own role and disabled_at but cannot update them", async () => {
    const a = await createGuest("anna");
    const { data, error } = await a.client
      .from("profiles")
      .select("role, disabled_at")
      .eq("id", a.id)
      .single();
    expect(error).toBeNull();
    expect(data).toEqual({ role: "guest", disabled_at: null });
    const { error: rErr } = await a.client.from("profiles").update({ role: "access" }).eq("id", a.id);
    expect(rErr).not.toBeNull();
    const { error: dErr } = await a.client
      .from("profiles")
      .update({ disabled_at: new Date().toISOString() })
      .eq("id", a.id);
    expect(dErr).not.toBeNull();
    const { data: after } = await admin
      .from("profiles")
      .select("role, disabled_at")
      .eq("id", a.id)
      .single();
    expect(after).toEqual({ role: "guest", disabled_at: null });
  });

  it("role rejects values other than guest and access", async () => {
    const a = await createGuest("anna");
    const { error } = await admin.from("profiles").update({ role: "admin" }).eq("id", a.id);
    expect(error?.code).toBe("23514");
  });
});
