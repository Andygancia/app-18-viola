import { beforeEach, describe, expect, it } from "vitest";
import { addGuestToPlanCore, generatePlanCore } from "@/lib/plan/manage";
import { admin, createGuest, resetDb } from "./helpers";

const NOW = new Date("2026-11-20T20:00:30Z");
const AUTO = { allowDefaultWindow: true };

async function mission(points: number, title: string): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind: "individual", title, points })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function setup() {
  await admin.from("missions").delete().gte("id", 0);
  await createGuest("host", { host: true });
  const guests = [];
  for (let i = 0; i < 3; i++) guests.push(await createGuest(`guest${i}`, { checkedIn: false }));
  await admin.from("event_settings").update({ group_size: 2, individual_per_player: 2 }).eq("id", 1);
  for (const [p, t] of [[10, "a"], [20, "b"], [30, "c"]] as const) await mission(p, t);
  return guests;
}

async function pointsOf(userId: string): Promise<number> {
  const { data, error } = await admin.from("mission_plan").select("points").eq("user_id", userId).eq("target", "user");
  if (error) throw error;
  return data!.reduce((s, r) => s + (r.points as number), 0);
}

async function storedLevel(): Promise<number | null> {
  const { data } = await admin.from("event_settings").select("plan_points_level").eq("id", 1).single();
  return data!.plan_points_level;
}

describe("plan points and level", () => {
  beforeEach(resetDb);

  it("generatePlanCore stores the level and points on user rows", async () => {
    const guests = await setup();
    const res = await generatePlanCore(admin, NOW, Math.random, AUTO);
    expect(res.error).toBeNull();
    expect(await storedLevel()).toBe(40);
    for (const g of guests) expect(await pointsOf(g.id)).toBe(40);
  });

  it("a late guest gets pool missions up to the stored level", async () => {
    await setup();
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const late = await createGuest("late", { checkedIn: false });
    await addGuestToPlanCore(admin, late.id, NOW);
    expect(await pointsOf(late.id)).toBe(await storedLevel());
  });

  it("a late guest falls back to the computed level when none is stored", async () => {
    await setup();
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    await admin.from("event_settings").update({ plan_points_level: null }).eq("id", 1);
    const late = await createGuest("late", { checkedIn: false });
    await addGuestToPlanCore(admin, late.id, NOW);
    expect(await pointsOf(late.id)).toBe(40);
  });

  it("a late guest targeted by a specific mission still reaches the full level", async () => {
    await setup();
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const late = await createGuest("late", { checkedIn: false });
    await admin
      .from("missions")
      .insert({ kind: "specific", title: "s", points: 30, target_user_id: late.id });
    await addGuestToPlanCore(admin, late.id, NOW);
    expect(await pointsOf(late.id)).toBe(await storedLevel());
  });
});
