import { beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, resetDb } from "./helpers";

type G = Awaited<ReturnType<typeof createGuest>>;

let missionId: number;

async function setPhase(phase: string) {
  const { error } = await admin.from("event_settings").update({ phase }).eq("id", 1);
  if (error) throw error;
}

async function planRow(userId: string, points: number, status = "released", mission: number | null = missionId) {
  const { error } = await admin.from("mission_plan").insert({
    mission_id: mission,
    target: "user",
    user_id: userId,
    points,
    status,
    planned_at: new Date().toISOString(),
  });
  if (error) throw error;
}

async function balance(apply: boolean) {
  const { data, error } = await admin.rpc("balance_points", { p_apply: apply });
  if (error) throw error;
  return data as { user_id: string; points: number }[];
}

async function balanceRows(userId?: string) {
  let q = admin.from("bonus_points").select("user_id, points, kind").eq("kind", "balance");
  if (userId) q = q.eq("user_id", userId);
  const { data, error } = await q;
  if (error) throw error;
  return data!;
}

describe("balance_points sql", () => {
  let a: G, b: G;

  beforeEach(async () => {
    await resetDb();
    a = await createGuest("anna");
    b = await createGuest("bruno");
    const { data, error } = await admin
      .from("missions")
      .insert({ kind: "individual", title: "m", points: 10 })
      .select("id")
      .single();
    if (error) throw error;
    missionId = data.id as number;
    await setPhase("finished");
  });

  it("credits the gap to present guests below the max", async () => {
    await planRow(a.id, 60);
    await planRow(b.id, 53);
    const rows = await balance(true);
    expect(rows).toEqual([{ user_id: b.id, points: 7 }]);
    expect(await balanceRows(b.id)).toHaveLength(1);
    expect(await balanceRows(a.id)).toHaveLength(0);
    const { data } = await admin.from("notifications").select("title, body, kind").eq("user_id", b.id);
    expect(data).toEqual([expect.objectContaining({ kind: "bonus", title: "BILANCIAMENTO", body: "+7 punti" })]);
  });

  it("dry run inserts nothing", async () => {
    await planRow(a.id, 60);
    await planRow(b.id, 53);
    expect(await balance(false)).toEqual([{ user_id: b.id, points: 7 }]);
    expect(await balanceRows()).toHaveLength(0);
  });

  it("balance twice credits once", async () => {
    await planRow(a.id, 60);
    await planRow(b.id, 53);
    await balance(true);
    expect(await balance(true)).toEqual([]);
    expect(await balanceRows(b.id)).toHaveLength(1);
  });

  it("absent guests are neither credited nor counted for the max", async () => {
    const c = await createGuest("carla", { checkedIn: false });
    await planRow(a.id, 60);
    await planRow(b.id, 53);
    await planRow(c.id, 100);
    const rows = await balance(true);
    expect(rows).toEqual([{ user_id: b.id, points: 7 }]);
    expect(await balanceRows(c.id)).toHaveLength(0);
  });

  it("cancelled rows do not count", async () => {
    await planRow(a.id, 60);
    await planRow(b.id, 53);
    await planRow(b.id, 40, "cancelled");
    await planRow(a.id, 90, "cancelled");
    expect(await balance(false)).toEqual([{ user_id: b.id, points: 7 }]);
  });

  it("inherited rows count for the receiver", async () => {
    await planRow(a.id, 60);
    await planRow(b.id, 53);
    await planRow(b.id, 7); // riga ereditata: user_id = B
    expect(await balance(false)).toEqual([]);
  });

  it("credits above 1000 are allowed for balance", async () => {
    await planRow(a.id, 1500);
    const rows = await balance(true);
    expect(rows).toEqual([{ user_id: b.id, points: 1500 }]);
    expect(await balanceRows(b.id)).toHaveLength(1);
  });

  it("applying outside the finished phase raises wrong_phase and writes nothing; dry run is fine", async () => {
    await planRow(a.id, 60);
    await planRow(b.id, 53);
    await setPhase("missions");
    const { error } = await admin.rpc("balance_points", { p_apply: true });
    expect(error?.message).toContain("wrong_phase");
    expect(await balanceRows()).toHaveLength(0);
    const { data: n } = await admin.from("notifications").select("id").eq("user_id", b.id).eq("title", "BILANCIAMENTO");
    expect(n).toEqual([]);
    expect(await balance(false)).toEqual([{ user_id: b.id, points: 7 }]);
  });

  it("rows whose mission was deleted do not count", async () => {
    await planRow(a.id, 60);
    await planRow(b.id, 53);
    const { data: m2 } = await admin
      .from("missions")
      .insert({ kind: "individual", title: "gone", points: 10 })
      .select("id")
      .single();
    await planRow(b.id, 7, "released", m2!.id as number);
    expect(await balance(false)).toEqual([]);
    await admin.from("missions").delete().eq("id", m2!.id);
    expect(await balance(false)).toEqual([{ user_id: b.id, points: 7 }]);
  });

  it("reset_evening clears plan_points_level", async () => {
    const { error } = await admin.from("event_settings").update({ plan_points_level: 60 }).eq("id", 1);
    if (error) throw error;
    const { error: rErr } = await admin.rpc("reset_evening");
    if (rErr) throw rErr;
    const { data } = await admin.from("event_settings").select("plan_points_level").eq("id", 1).single();
    expect(data!.plan_points_level).toBeNull();
  });
});
