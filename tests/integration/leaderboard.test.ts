import { beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, resetDb } from "./helpers";

type Row = { user_id: string; display_name: string; points: number; completed: number };

async function mission(kind: string, points: number): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind, title: "m", points })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function assign(missionId: number, target: { user_id?: string; group_id?: number }) {
  const { data, error } = await admin
    .from("assignments")
    .insert({ mission_id: missionId, ...target })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function submit(assignmentId: number, by: string, status: string) {
  // The insert trigger forces "pending"; the review status is set afterwards.
  const { data, error } = await admin
    .from("submissions")
    .insert({ assignment_id: assignmentId, submitted_by: by })
    .select("id")
    .single();
  if (error) throw error;
  if (status === "pending") return;
  const { error: uErr } = await admin.from("submissions").update({ status }).eq("id", data.id);
  if (uErr) throw uErr;
}

async function board(client: Awaited<ReturnType<typeof createGuest>>["client"]) {
  const { data, error } = await client.rpc("leaderboard");
  return { rows: (data ?? []) as Row[], error };
}

describe("leaderboard", () => {
  beforeEach(resetDb);

  it("points sum individual and group", async () => {
    const host = await createGuest("host", { host: true });
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    const { data: g } = await admin.from("groups").insert({ name: "g" }).select("id").single();
    await admin.from("group_members").insert([
      { group_id: g!.id, user_id: a.id },
      { group_id: g!.id, user_id: b.id },
    ]);
    await submit(await assign(await mission("individual", 10), { user_id: a.id }), a.id, "approved");
    await submit(await assign(await mission("individual", 5), { user_id: a.id }), a.id, "pending");
    await submit(await assign(await mission("group", 20), { group_id: g!.id }), a.id, "approved");
    const { rows, error } = await board(host.client);
    expect(error).toBeNull();
    const byName = Object.fromEntries(rows.map((r) => [r.display_name, r]));
    expect(byName.anna).toMatchObject({ points: 30, completed: 2 });
    expect(byName.bruno).toMatchObject({ points: 20, completed: 1 });
    expect(rows[0].display_name).toBe("anna");
  });

  it("points counted once per assignment", async () => {
    const host = await createGuest("host", { host: true });
    const a = await createGuest("anna");
    const asg = await assign(await mission("individual", 10), { user_id: a.id });
    await submit(asg, a.id, "rejected");
    await submit(asg, a.id, "approved");
    const { rows } = await board(host.client);
    expect(rows.find((r) => r.display_name === "anna")).toMatchObject({ points: 10, completed: 1 });
  });

  it("zero point guests listed", async () => {
    const host = await createGuest("host", { host: true });
    await createGuest("carla");
    const { rows } = await board(host.client);
    expect(rows.find((r) => r.display_name === "carla")).toMatchObject({ points: 0, completed: 0 });
  });

  it("hidden for guests until visible", async () => {
    const host = await createGuest("host", { host: true });
    const a = await createGuest("anna");
    const denied = await board(a.client);
    expect(denied.error?.message).toContain("leaderboard_hidden");
    expect((await board(host.client)).rows.length).toBe(1);
    await admin.from("event_settings").update({ leaderboard_visible: true }).eq("id", 1);
    const ok = await board(a.client);
    expect(ok.error).toBeNull();
    expect(ok.rows.length).toBe(1);
  });

  it("host excluded from leaderboard", async () => {
    const host = await createGuest("host", { host: true });
    await createGuest("anna");
    const { rows } = await board(host.client);
    expect(rows.map((r) => r.display_name)).toEqual(["anna"]);
  });

  it("my_points works while hidden", async () => {
    const a = await createGuest("anna");
    await submit(await assign(await mission("individual", 7), { user_id: a.id }), a.id, "approved");
    const { data, error } = await a.client.rpc("my_points");
    expect(error).toBeNull();
    expect(data).toBe(7);
  });
});
