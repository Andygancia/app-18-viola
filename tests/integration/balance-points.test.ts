import { beforeEach, describe, expect, it } from "vitest";
import { listBonusesCore } from "@/lib/bonus/manage";
import { applyBalanceCore, previewBalanceCore } from "@/lib/points/balance";
import { admin, createGuest, resetDb } from "./helpers";

let missionId: number;

async function planRow(userId: string, points: number) {
  const { error } = await admin.from("mission_plan").insert({
    mission_id: missionId,
    target: "user",
    user_id: userId,
    points,
    status: "released",
    planned_at: new Date().toISOString(),
  });
  if (error) throw error;
}

describe("balance points core", () => {
  let a: Awaited<ReturnType<typeof createGuest>>;
  let b: Awaited<ReturnType<typeof createGuest>>;

  beforeEach(async () => {
    await resetDb();
    a = await createGuest("anna");
    b = await createGuest("bruno");
    const m = await admin.from("missions").insert({ kind: "individual", title: "m", points: 10 }).select("id").single();
    if (m.error) throw m.error;
    missionId = m.data.id as number;
    await admin.from("event_settings").update({ phase: "finished" }).eq("id", 1);
    await planRow(a.id, 60);
    await planRow(b.id, 53);
  });

  it("preview returns labels and points without writing", async () => {
    expect(await previewBalanceCore(admin)).toEqual([{ userId: b.id, label: "bruno", points: 7 }]);
    expect(await listBonusesCore(admin)).toEqual([]);
  });

  it("apply writes balance rows that the history lists with kind balance", async () => {
    expect(await applyBalanceCore(admin)).toEqual([{ userId: b.id, label: "bruno", points: 7 }]);
    const list = await listBonusesCore(admin);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ user_id: b.id, points: 7, kind: "balance" });
    expect(await applyBalanceCore(admin)).toEqual([]);
  });

  it("apply outside the finished phase throws wrong_phase and writes nothing", async () => {
    await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    await expect(applyBalanceCore(admin)).rejects.toThrow("wrong_phase");
    expect(await listBonusesCore(admin)).toEqual([]);
  });
});
