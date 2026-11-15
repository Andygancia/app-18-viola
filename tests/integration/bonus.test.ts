import { beforeEach, describe, expect, it } from "vitest";
import { awardBonusCore, listBonusesCore, revokeBonusCore } from "@/lib/bonus/manage";
import { admin, createGuest, resetDb } from "./helpers";

async function count(): Promise<number> {
  const { count: c, error } = await admin
    .from("bonus_points")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return c ?? 0;
}

describe("bonus points", () => {
  beforeEach(resetDb);

  it("awards points to several guests and notifies each", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    expect(await awardBonusCore(admin, [a.id, b.id], 15)).toEqual({ error: null });
    for (const g of [a, b]) {
      const { data } = await g.client.rpc("my_points");
      expect(data).toBe(15);
      const { data: n } = await g.client.from("notifications").select("kind, title, body");
      expect(n).toEqual([{ kind: "bonus", title: "BONUS", body: "+15 punti" }]);
    }
  });

  it("leaderboard adds bonus to mission points, completed unchanged", async () => {
    const host = await createGuest("host", { host: true });
    const a = await createGuest("anna");
    const { data: m } = await admin
      .from("missions").insert({ kind: "individual", title: "m", points: 10 }).select("id").single();
    const { data: as } = await admin
      .from("assignments").insert({ mission_id: m!.id, user_id: a.id }).select("id").single();
    await admin.from("submissions").insert({ assignment_id: as!.id, submitted_by: a.id });
    await admin.from("submissions").update({ status: "approved" }).eq("assignment_id", as!.id);
    await awardBonusCore(admin, [a.id], 5);
    const { data, error } = await host.client.rpc("leaderboard");
    expect(error).toBeNull();
    const row = (data as { user_id: string; points: number; completed: number }[]).find(
      (r) => r.user_id === a.id,
    );
    expect(row).toMatchObject({ points: 15, completed: 1 });
  });

  it("rejects invalid points", async () => {
    const a = await createGuest("anna");
    for (const p of [0, 1001, 2.5]) {
      expect(await awardBonusCore(admin, [a.id], p)).toEqual({ error: "invalid_points" });
    }
    expect(await count()).toBe(0);
  });

  it("rejects disabled, access or host recipients atomically", async () => {
    const ok = await createGuest("anna");
    const disabled = await createGuest("bruno");
    await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", disabled.id);
    const access = await createGuest("qr", { role: "access" });
    const host = await createGuest("host", { host: true });
    for (const bad of [disabled.id, access.id, host.id]) {
      expect(await awardBonusCore(admin, [ok.id, bad], 5)).toEqual({ error: "invalid_guest" });
    }
    expect(await count()).toBe(0);
    const { count: notifs } = await admin
      .from("notifications").select("*", { count: "exact", head: true }).eq("kind", "bonus");
    expect(notifs).toBe(0);
  });

  it("empty list", async () => {
    expect(await awardBonusCore(admin, [], 5)).toEqual({ error: "no_guests" });
  });

  it("revoke removes points without notifying and is idempotent", async () => {
    const a = await createGuest("anna");
    await awardBonusCore(admin, [a.id], 7);
    const { data: rows } = await admin.from("bonus_points").select("id");
    const id = rows![0].id as number;
    await revokeBonusCore(admin, id);
    await revokeBonusCore(admin, id);
    expect((await a.client.rpc("my_points")).data).toBe(0);
    const { data: n } = await a.client.from("notifications").select("id");
    expect(n).toHaveLength(1);
  });

  it("guests cannot read or write bonus_points", async () => {
    const a = await createGuest("anna");
    await awardBonusCore(admin, [a.id], 3);
    const sel = await a.client.from("bonus_points").select("*");
    expect(sel.error || (sel.data ?? []).length === 0).toBeTruthy();
    const ins = await a.client.from("bonus_points").insert({ user_id: a.id, points: 5 });
    expect(ins.error).not.toBeNull();
  });

  it("reset clears bonuses", async () => {
    const a = await createGuest("anna");
    await awardBonusCore(admin, [a.id], 3);
    const { error } = await admin.rpc("reset_evening");
    expect(error).toBeNull();
    expect(await count()).toBe(0);
  });

  it("listBonusesCore returns newest first with names", async () => {
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    await awardBonusCore(admin, [a.id], 3);
    await awardBonusCore(admin, [b.id], 9);
    const list = await listBonusesCore(admin);
    expect(list.map((r) => [r.display_name, r.points])).toEqual([["bruno", 9], ["anna", 3]]);
    expect(list[0]).toMatchObject({ user_id: b.id, nickname: null });
  });
});
