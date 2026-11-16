import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, resetDb } from "./helpers";

const dbUrl =
  process.env.SUPABASE_TEST_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

async function sql<T = Record<string, unknown>>(q: string, params: unknown[] = []): Promise<T[]> {
  const pg = new Client({ connectionString: dbUrl });
  await pg.connect();
  try {
    return (await pg.query(q, params)).rows as T[];
  } finally {
    await pg.end();
  }
}

async function mission(fields: Record<string, unknown> = {}): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind: "individual", title: "m", points: 10, ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function settings() {
  const { data, error } = await admin.from("event_settings").select("*").eq("id", 1).single();
  if (error) throw error;
  return data;
}

describe("mission plan schema", () => {
  beforeEach(resetDb);

  it("converts wave missions to recipient modes", async () => {
    const { data: wAll } = await admin
      .from("waves")
      .insert({ name: "A", status: "scheduled", scheduled_at: "2026-11-20T20:00:00Z", target_mode: "all" })
      .select("id")
      .single();
    const { data: wRnd } = await admin
      .from("waves")
      .insert({
        name: "B",
        status: "scheduled",
        scheduled_at: "2026-11-20T21:00:00Z",
        target_mode: "random",
        target_count: 3,
      })
      .select("id")
      .single();
    const a = await mission({ wave_id: wAll!.id });
    const b = await mission({ wave_id: wRnd!.id });
    const c = await mission();
    // Re-run the migration's conversion statements on this data.
    const file = readFileSync(path.resolve("supabase/migrations/0020_mission_plan.sql"), "utf8");
    const block = file.split("-- conversion:begin")[1].split("-- conversion:end")[0];
    await sql(block);
    const { data } = await admin
      .from("missions")
      .select("id, recipients, random_count, suggested_at")
      .in("id", [a, b, c]);
    const by = Object.fromEntries(data!.map((m) => [m.id, m]));
    expect(by[a].recipients).toBe("all");
    expect(Date.parse(by[a].suggested_at)).toBe(Date.parse("2026-11-20T20:00:00Z"));
    expect(by[b].recipients).toBe("random");
    expect(by[b].random_count).toBe(3);
    expect(Date.parse(by[b].suggested_at)).toBe(Date.parse("2026-11-20T21:00:00Z"));
    expect(by[c].recipients).toBe("normal");
    expect(by[c].suggested_at).toBeNull();
  });

  it("enforces the random_count check", async () => {
    const { error } = await admin
      .from("missions")
      .insert({ kind: "individual", title: "x", points: 1, recipients: "random" });
    expect(error).not.toBeNull();
  });

  it("hides mission_plan from guests and opens it to the host", async () => {
    const host = await createGuest("Host", { host: true, pin: "1111" });
    const g = await createGuest("Anna");
    const m = await mission();
    const row = { mission_id: m, target: "user", user_id: g.id, planned_at: new Date().toISOString() };
    const { error: seed } = await admin.from("mission_plan").insert(row);
    expect(seed).toBeNull();

    const sel = await g.client.from("mission_plan").select("id");
    expect(sel.data ?? []).toHaveLength(0);
    const ins = await g.client.from("mission_plan").insert(row);
    expect(ins.error).not.toBeNull();
    const upd = await g.client.from("mission_plan").update({ status: "cancelled" }).eq("mission_id", m).select();
    expect(upd.data ?? []).toHaveLength(0);

    const hsel = await host.client.from("mission_plan").select("id");
    expect(hsel.error).toBeNull();
    expect(hsel.data).toHaveLength(1);
    const hins = await host.client.from("mission_plan").insert({ ...row, planned_at: new Date().toISOString() });
    expect(hins.error).toBeNull();
    const hupd = await host.client.from("mission_plan").update({ status: "waiting" }).eq("mission_id", m).select();
    expect(hupd.error).toBeNull();
    expect(hupd.data!.length).toBeGreaterThan(0);
  });

  it("flags the plan stale only when a plan exists and nothing is released", async () => {
    const m = await mission();
    await admin.from("missions").update({ title: "n1" }).eq("id", m);
    expect((await settings()).plan_stale).toBe(false);

    await admin.from("event_settings").update({ plan_generated_at: new Date().toISOString() }).eq("id", 1);
    expect((await settings()).plan_stale).toBe(false);
    await admin.from("missions").update({ title: "n2" }).eq("id", m);
    expect((await settings()).plan_stale).toBe(true);

    // group_size / individual_per_player updates
    await admin.from("event_settings").update({ plan_stale: false }).eq("id", 1);
    await admin.from("event_settings").update({ group_size: 5 }).eq("id", 1);
    expect((await settings()).plan_stale).toBe(true);
    await admin.from("event_settings").update({ plan_stale: false }).eq("id", 1);
    await admin.from("event_settings").update({ individual_per_player: 4 }).eq("id", 1);
    expect((await settings()).plan_stale).toBe(true);

    // mission_audience change
    const g = await createGuest("Anna");
    await admin.from("event_settings").update({ plan_stale: false }).eq("id", 1);
    await admin.from("mission_audience").insert({ mission_id: m, user_id: g.id });
    expect((await settings()).plan_stale).toBe(true);

    // once a row is released, staleness stops
    await admin.from("event_settings").update({ plan_stale: false }).eq("id", 1);
    await admin.from("mission_plan").insert({
      mission_id: m,
      target: "all",
      planned_at: new Date().toISOString(),
      status: "released",
    });
    await admin.from("missions").update({ title: "n3" }).eq("id", m);
    expect((await settings()).plan_stale).toBe(false);
  });

  it("reset_evening clears plan rows and window fields", async () => {
    const m = await mission();
    await admin.from("mission_plan").insert({ mission_id: m, target: "all", planned_at: new Date().toISOString() });
    await admin
      .from("event_settings")
      .update({
        plan_window_start: new Date().toISOString(),
        plan_window_end: new Date(Date.now() + 3600_000).toISOString(),
        plan_generated_at: new Date().toISOString(),
        plan_stale: true,
      })
      .eq("id", 1);
    const { error } = await admin.rpc("reset_evening");
    expect(error).toBeNull();
    const { count } = await admin.from("mission_plan").select("id", { count: "exact", head: true });
    expect(count).toBe(0);
    const s = await settings();
    expect(s.plan_window_start).toBeNull();
    expect(s.plan_window_end).toBeNull();
    expect(s.plan_generated_at).toBeNull();
    expect(s.plan_stale).toBe(false);
  });

  it("swaps the cron job and the engine stub is service-role only", async () => {
    const jobs = await sql<{ jobname: string }>("select jobname from cron.job");
    const names = jobs.map((j) => j.jobname);
    expect(names).toContain("release-due-plan");
    expect(names).not.toContain("release-due-waves");
    const { data, error } = await admin.rpc("release_due_plan");
    expect(error).toBeNull();
    expect(data).toBe(0);
    const host = await createGuest("Host", { host: true, pin: "1111" });
    const denied = await host.client.rpc("release_due_plan");
    expect(denied.error).not.toBeNull();
  });
});
