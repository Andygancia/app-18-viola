import { beforeEach, describe, expect, it } from "vitest";
import {
  loadShuttleCore, setBackBoardedCore, setGuestShuttleCore, setShuttleTripCore,
} from "@/lib/access/shuttle";
import { admin, createGuest, resetDb } from "./helpers";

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

    await setShuttleTripCore(admin, "back");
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
    await setShuttleTripCore(admin, "back");
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: driver.id }, g.id, true))
      .toEqual({ error: null });
    expect((await prof(g.id)).back_boarded_at).not.toBeNull();
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: driver.id }, g.id, false))
      .toEqual({ error: null });
    expect((await prof(g.id)).back_boarded_at).toBeNull();
  });

  it("driver is rejected on trip out", async () => {
    const { driver, g } = await setup();
    await setShuttleTripCore(admin, "out");
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: driver.id }, g.id, true))
      .toEqual({ error: "not_allowed" });
    expect((await prof(g.id)).back_boarded_at).toBeNull();
  });

  it("driver is rejected when the target lacks shuttle_back", async () => {
    const { driver } = await setup();
    const other = await createGuest("Bruno");
    await setShuttleTripCore(admin, "back");
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: driver.id }, other.id, true))
      .toEqual({ error: "not_allowed" });
    expect((await prof(other.id)).back_boarded_at).toBeNull();
  });

  it("driver is rejected when the target is disabled", async () => {
    const { driver, g } = await setup();
    await setShuttleTripCore(admin, "back");
    await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", g.id);
    expect(await setBackBoardedCore(admin, { kind: "driver", userId: driver.id }, g.id, true))
      .toEqual({ error: "not_allowed" });
    expect((await prof(g.id)).back_boarded_at).toBeNull();
  });

  it("a guest actor is rejected; so is a disabled driver", async () => {
    const { driver, g } = await setup();
    await setShuttleTripCore(admin, "back");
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
    await setShuttleTripCore(admin, "none");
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
    await setShuttleTripCore(admin, "back");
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
    await setShuttleTripCore(admin, "back");
    const { error } = await admin.rpc("reset_evening");
    expect(error).toBeNull();
    expect(await prof(g.id)).toEqual({ shuttle_out: false, shuttle_back: false, back_boarded_at: null });
    expect(await trip()).toBe("none");
  });
});
