import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { beforeEach, describe, expect, it } from "vitest";
import {
  loadShuttleCore, setBackBoardedCore, setAllShuttleCore, setGuestShuttleCore, setShuttleModeCore, setShuttleReturnAtCore,
} from "@/lib/access/shuttle";
import { admin, createGuest, resetDb } from "./helpers";

const dbUrl = process.env.SUPABASE_TEST_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

async function prof(id: string) {
  const { data, error } = await admin
    .from("profiles")
    .select("shuttle_out, shuttle_back, back_boarded_at")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
}

async function trip() {
  const { data } = await admin.from("event_settings").select("shuttle_trip").eq("id", 1).single();
  return data!.shuttle_trip as string;
}

describe("navetta", () => {
  beforeEach(resetDb);

  async function setup() {
    const driver = await createGuest("Autista", { role: "access" });
    const g = await createGuest("Anna");
    await setGuestShuttleCore(admin, g.id, { back: true });
    return { driver, g };
  }

  it("access user can read the columns and trip; a guest cannot write them", async () => {
    const { driver, g } = await setup();
    const { data, error } = await driver.client
      .from("profiles").select("shuttle_out, shuttle_back, back_boarded_at").eq("id", g.id).single();
    expect(error).toBeNull();
    expect(data!.shuttle_back).toBe(true);
    const { error: e2 } = await driver.client.from("event_settings").select("shuttle_trip").eq("id", 1).single();
    expect(e2).toBeNull();

    await setShuttleModeCore(admin, "back");
    const now = new Date().toISOString();
    const r1 = await g.client.from("profiles").update({ back_boarded_at: now }).eq("id", g.id).select();
    const r2 = await g.client.from("profiles").update({ shuttle_back: false }).eq("id", g.id).select();
    const r3 = await g.client.from("event_settings").update({ shuttle_trip: "out" }).eq("id", 1).select();
    for (const r of [r1, r2, r3]) expect(r.error || (r.data ?? []).length === 0).toBeTruthy();
    expect((await prof(g.id)).back_boarded_at).toBeNull();
    expect((await prof(g.id)).shuttle_back).toBe(true);
    expect(await trip()).toBe("back");
  });

  it("driver boards with trip back", async () => {
    const { driver, g } = await setup();
    await setShuttleModeCore(admin, "back");
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: driver.id }, g.id, true))
      .toEqual({ error: null });
    expect((await prof(g.id)).back_boarded_at).not.toBeNull();
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: driver.id }, g.id, false))
      .toEqual({ error: null });
    expect((await prof(g.id)).back_boarded_at).toBeNull();
  });

  it("driver is rejected on trip out", async () => {
    const { driver, g } = await setup();
    await setShuttleModeCore(admin, "out");
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: driver.id }, g.id, true))
      .toEqual({ error: "not_allowed" });
    expect((await prof(g.id)).back_boarded_at).toBeNull();
  });

  it("driver is rejected when the target lacks shuttle_back", async () => {
    const { driver } = await setup();
    const other = await createGuest("Bruno");
    await setShuttleModeCore(admin, "back");
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: driver.id }, other.id, true))
      .toEqual({ error: "not_allowed" });
    expect((await prof(other.id)).back_boarded_at).toBeNull();
  });

  it("driver is rejected when the target is disabled", async () => {
    const { driver, g } = await setup();
    await setShuttleModeCore(admin, "back");
    await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", g.id);
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: driver.id }, g.id, true))
      .toEqual({ error: "not_allowed" });
    expect((await prof(g.id)).back_boarded_at).toBeNull();
  });

  it("a guest actor is rejected; so is a disabled driver", async () => {
    const { driver, g } = await setup();
    await setShuttleModeCore(admin, "back");
    const other = await createGuest("Carla");
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: other.id }, g.id, true))
      .toEqual({ error: "not_allowed" });
    await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", driver.id);
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: driver.id }, g.id, true))
      .toEqual({ error: "not_allowed" });
    expect((await prof(g.id)).back_boarded_at).toBeNull();
  });

  it("host can set and clear boarding at any time", async () => {
    const { g } = await setup();
    await setShuttleModeCore(admin, "none");
    expect(await setBackBoardedCore(admin, { kind: "host" }, g.id, true)).toEqual({ error: null });
    expect((await prof(g.id)).back_boarded_at).not.toBeNull();
    expect(await setBackBoardedCore(admin, { kind: "host" }, g.id, false)).toEqual({ error: null });
    expect((await prof(g.id)).back_boarded_at).toBeNull();
    const other = await createGuest("Bruno");
    expect(await setBackBoardedCore(admin, { kind: "host" }, other.id, true)).toEqual({ error: "not_allowed" });
  });

  it("setGuestShuttleCore back:false clears boarding; ineligible users are not_found", async () => {
    const { g } = await setup();
    await setBackBoardedCore(admin, { kind: "host" }, g.id, true);
    expect(await setGuestShuttleCore(admin, g.id, { back: false })).toEqual({ error: null });
    const p = await prof(g.id);
    expect(p.shuttle_back).toBe(false);
    expect(p.back_boarded_at).toBeNull();
    const x = await createGuest("Porta", { role: "access" });
    expect(await setGuestShuttleCore(admin, x.id, { out: true })).toEqual({ error: "not_found" });
    expect((await prof(x.id)).shuttle_out).toBe(false);
  });

  it("loadShuttleCore returns trip and eligible guests only, with an access client", async () => {
    const { driver, g } = await setup();
    const dis = await createGuest("Dino");
    await setGuestShuttleCore(admin, dis.id, { out: true });
    await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", dis.id);
    await setShuttleModeCore(admin, "back");
    const res = await loadShuttleCore(driver.client);
    expect(res.trip).toBe("back");
    const ids = res.rows.map((r) => r.id);
    expect(ids).toContain(g.id);
    expect(ids).not.toContain(dis.id);
    expect(ids).not.toContain(driver.id);
  });

  it("reset_evening clears flags and trip", async () => {
    const { g } = await setup();
    await setGuestShuttleCore(admin, g.id, { out: true });
    await setBackBoardedCore(admin, { kind: "host" }, g.id, true);
    await setShuttleModeCore(admin, "back");
    const { error } = await admin.rpc("reset_evening");
    expect(error).toBeNull();
    expect(await prof(g.id)).toEqual({ shuttle_out: false, shuttle_back: false, back_boarded_at: null });
    expect(await trip()).toBe("auto");
    const { data } = await admin.from("event_settings").select("shuttle_return_at").eq("id", 1).single();
    expect(data!.shuttle_return_at).toBeNull();
  });

  it("default mode is auto with no return time after resetDb", async () => {
    expect(await trip()).toBe("auto");
    const { data } = await admin.from("event_settings").select("shuttle_return_at").eq("id", 1).single();
    expect(data!.shuttle_return_at).toBeNull();
  });

  it("migration 0019 converts none to auto and accepts auto", async () => {
    const sql = readFileSync(path.resolve("supabase/migrations/0019_shuttle_return.sql"), "utf8");
    expect(sql).toContain("set shuttle_trip = 'auto' where shuttle_trip = 'none'");
    const pg = new Client({ connectionString: dbUrl });
    await pg.connect();
    try {
      await pg.query("update public.event_settings set shuttle_trip = 'none' where id = 1");
      await pg.query("update public.event_settings set shuttle_trip = 'auto' where shuttle_trip = 'none'");
    } finally {
      await pg.end();
    }
    expect(await trip()).toBe("auto");
    await expect(setShuttleModeCore(admin, "bogus" as never)).rejects.toThrow();
  });

  it("auto mode: driver allowed with return time in the past, rejected in future or null", async () => {
    const { driver, g } = await setup();
    const D = { kind: "driver", userId: driver.id } as const;
    const now = new Date("2026-05-17T00:00:00.000Z");
    await setShuttleModeCore(admin, "auto");
    await setShuttleReturnAtCore(admin, null);
    expect(await setBackBoardedCore(admin, D, g.id, true, now)).toEqual({ error: "not_allowed" });
    await setShuttleReturnAtCore(admin, "2026-05-17T00:00:01.000Z");
    expect(await setBackBoardedCore(admin, D, g.id, true, now)).toEqual({ error: "not_allowed" });
    await setShuttleReturnAtCore(admin, "2026-05-17T00:00:00.000Z");
    expect(await setBackBoardedCore(admin, D, g.id, true, now)).toEqual({ error: null });
    expect((await prof(g.id)).back_boarded_at).not.toBeNull();
  });

  it("forced none rejects the driver even with a past return time", async () => {
    const { driver, g } = await setup();
    await setShuttleReturnAtCore(admin, "2026-05-16T00:00:00.000Z");
    await setShuttleModeCore(admin, "none");
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: driver.id }, g.id, true, new Date("2026-05-17T00:00:00.000Z")))
      .toEqual({ error: "not_allowed" });
  });

  it("loadShuttleCore reports mode, returnAt and the effective trip", async () => {
    const { driver } = await setup();
    await setShuttleReturnAtCore(admin, "2026-05-17T00:00:00.000Z");
    let res = await loadShuttleCore(driver.client, new Date("2026-05-16T23:59:59.000Z"));
    expect(res.mode).toBe("auto");
    expect(new Date(res.returnAt!).toISOString()).toBe("2026-05-17T00:00:00.000Z");
    expect(res.trip).toBe("out");
    res = await loadShuttleCore(driver.client, new Date("2026-05-17T00:00:00.000Z"));
    expect(res.trip).toBe("back");
    await setShuttleModeCore(admin, "none");
    res = await loadShuttleCore(driver.client, new Date("2026-05-17T00:00:00.000Z"));
    expect(res.trip).toBe("none");
  });

  it("setAllShuttleCore ticks only eligible guests", async () => {
    const a = await createGuest("Anna");
    const b = await createGuest("Bruno");
    const dis = await createGuest("Dino");
    await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", dis.id);
    const acc = await createGuest("Porta", { role: "access" });
    const host = await createGuest("Host");
    await admin.from("profiles").update({ is_host: true }).eq("id", host.id);
    await setAllShuttleCore(admin, "out", true);
    await setAllShuttleCore(admin, "back", true);
    for (const id of [a.id, b.id]) {
      const p = await prof(id);
      expect(p.shuttle_out).toBe(true);
      expect(p.shuttle_back).toBe(true);
    }
    for (const id of [dis.id, acc.id, host.id]) {
      const p = await prof(id);
      expect(p.shuttle_out).toBe(false);
      expect(p.shuttle_back).toBe(false);
    }
  });
});
