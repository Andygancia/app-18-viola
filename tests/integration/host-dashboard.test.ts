import { beforeEach, describe, expect, it } from "vitest";
import { loadDashboard } from "@/lib/host/dashboard";
import { admin, createGuest, resetDb } from "./helpers";

async function load() {
  const host = await createGuest("Dashhost", { host: true });
  return loadDashboard(host.client, admin);
}

describe("loadDashboard", () => {
  beforeEach(resetDb);

  it("is all zeros with only a host", async () => {
    const d = await load();
    expect(d.failed).toEqual([]);
    expect(d.phase).toBe("arrival");
    expect(d.guests).toEqual({ total: 0, present: 0, rulesRead: 0, recent: [] });
    expect(d.review).toEqual({ proofs: 0, contested: 0 });
    expect(d.plan).toEqual({ released: 0, total: 0, waiting: 0, next: null, recentProofs: 0 });
    expect(d.top3).toEqual([]);
    expect(d.shuttle.out).toBe(0);
    expect(d.songs).toEqual({ queued: 0, played: 0 });
  });

  it("counts a waiting row but has no next", async () => {
    await admin.from("mission_plan").insert({ target: "all", planned_at: new Date(Date.now() + 3600_000).toISOString(), status: "waiting" });
    const d = await load();
    expect(d.plan.waiting).toBe(1);
    expect(d.plan.next).toBeNull();
  });

  it("picks the next planned row with title fallback", async () => {
    await admin.from("mission_plan").insert({ target: "all", planned_at: new Date(Date.now() + 3600_000).toISOString(), status: "planned" });
    const d = await load();
    expect(d.plan.next?.title).toBe("Missione");
  });

  it("counts present guests and lists recent check-ins", async () => {
    const uno = await createGuest("Ospite Uno");
    await createGuest("Ospite Due", { checkedIn: false });
    const d = await load();
    expect(d.guests.total).toBe(2);
    expect(d.guests.present).toBe(1);
    expect(d.guests.recent).toHaveLength(1);
    expect(d.guests.recent[0].id).toBe(uno.id);
    expect(d.guests.recent[0].name).toBe("Ospite Uno");
  });

  it("reports a failed section instead of silent zeros", async () => {
    const host = await createGuest("Dashhost", { host: true });
    const broken = new Proxy(host.client, {
      get: (t, k, r) =>
        k === "rpc" ? async () => ({ data: null, error: { message: "x" } }) : Reflect.get(t, k, r),
    });
    const d = await loadDashboard(broken, admin);
    expect(d.failed).toEqual(["top3"]);
    expect(d.top3).toEqual([]);
  });

  it("excludes cancelled rows from plan.total", async () => {
    const at = new Date(Date.now() + 3600_000).toISOString();
    await admin.from("mission_plan").insert([
      { target: "all", planned_at: at, status: "planned" },
      { target: "all", planned_at: at, status: "cancelled" },
    ]);
    const d = await load();
    expect(d.plan.total).toBe(1);
  });
});
