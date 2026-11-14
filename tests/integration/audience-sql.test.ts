import { beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, resetDb } from "./helpers";

type G = Awaited<ReturnType<typeof createGuest>>;

async function guests(n: number): Promise<G[]> {
  const out: G[] = [];
  for (let i = 0; i < n; i++) out.push(await createGuest(`guest${i}`));
  return out;
}

async function setPhase(phase: string) {
  const { error } = await admin.from("event_settings").update({ phase }).eq("id", 1);
  if (error) throw error;
}

async function wave(fields: Record<string, unknown> = {}): Promise<number> {
  const { data, error } = await admin
    .from("waves")
    .insert({ name: "Ondata", ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function mission(fields: Record<string, unknown>): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind: "individual", title: "m", points: 10, ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function audience(missionId: number, userIds: string[]) {
  const { error } = await admin
    .from("mission_audience")
    .insert(userIds.map((user_id) => ({ mission_id: missionId, user_id })));
  if (error) throw error;
}

async function group(name: string, members: string[]): Promise<number> {
  const { data, error } = await admin.from("groups").insert({ name }).select("id").single();
  if (error) throw error;
  const { error: mErr } = await admin
    .from("group_members")
    .insert(members.map((user_id) => ({ group_id: data.id, user_id })));
  if (mErr) throw mErr;
  return data.id as number;
}

async function release(w: number) {
  const { error } = await admin.rpc("release_wave", { p_wave_id: w });
  if (error) throw error;
}

async function assignedUsers(m: number): Promise<string[]> {
  const { data, error } = await admin.from("assignments").select("user_id").eq("mission_id", m);
  if (error) throw error;
  return data.map((r) => r.user_id as string).sort();
}

async function assignedGroups(m: number): Promise<number[]> {
  const { data, error } = await admin.from("assignments").select("group_id").eq("mission_id", m);
  if (error) throw error;
  return data.map((r) => r.group_id as number).sort();
}

describe("mission audience in release_wave", () => {
  beforeEach(resetDb);

  it("release_wave all: except skips excluded guest", async () => {
    const [a, b, c] = await guests(3);
    await setPhase("missions");
    const w = await wave();
    const m = await mission({ wave_id: w, audience: "except" });
    await audience(m, [b.id]);
    await release(w);
    expect(await assignedUsers(m)).toEqual([a.id, c.id].sort());
  });

  it("release_wave random: only mission goes to chosen guests regardless of draw", async () => {
    const [, b, c] = await guests(4);
    await setPhase("missions");
    const w = await wave({ target_mode: "random", target_count: 1 });
    const m = await mission({ wave_id: w, audience: "only" });
    await audience(m, [b.id, c.id]);
    await release(w);
    expect(await assignedUsers(m)).toEqual([b.id, c.id].sort());
  });

  it("release_wave group: except skips teams with an excluded member, only picks teams with a chosen member", async () => {
    const [a, b, c] = await guests(3);
    await setPhase("missions");
    await group("team1", [a.id, b.id]);
    const team2 = await group("team2", [c.id]);
    const w = await wave();
    const x = await mission({ kind: "group", wave_id: w, audience: "except" });
    await audience(x, [b.id]);
    const y = await mission({ kind: "group", wave_id: w, audience: "only" });
    await audience(y, [c.id]);
    await release(w);
    expect(await assignedGroups(x)).toEqual([team2]);
    expect(await assignedGroups(y)).toEqual([team2]);
  });

  it("guest cannot read mission_audience", async () => {
    const host = await createGuest("host", { host: true });
    const [a, b] = await guests(2);
    const m = await mission({ audience: "except" });
    await audience(m, [b.id]);
    const { data: guestRows, error: gErr } = await a.client.from("mission_audience").select();
    expect(gErr).toBeNull();
    expect(guestRows).toEqual([]);
    const { data: hostRows, error: hErr } = await host.client.from("mission_audience").select();
    expect(hErr).toBeNull();
    expect(hostRows).toEqual([{ mission_id: m, user_id: b.id }]);
  });

  it("reset_evening sets audience back to all and empties mission_audience", async () => {
    const [, b] = await guests(2);
    const m = await mission({ audience: "only" });
    await audience(m, [b.id]);
    const { error } = await admin.rpc("reset_evening");
    expect(error).toBeNull();
    const { data: row } = await admin.from("missions").select("audience").eq("id", m).single();
    expect(row?.audience).toBe("all");
    const { data: rows } = await admin.from("mission_audience").select();
    expect(rows).toEqual([]);
  });
});
