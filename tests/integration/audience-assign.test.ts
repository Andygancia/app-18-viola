import { beforeEach, describe, expect, it } from "vitest";
import { setMissionAudienceCore } from "@/lib/missions/audience";
import { assignLateJoiner, startMissionsPhase } from "@/lib/missions/phase";
import { admin, createGuest, resetDb } from "./helpers";

async function clearMissions() {
  const { error } = await admin.from("missions").delete().gt("id", 0);
  if (error) throw error;
}

async function perPlayer(n: number) {
  const { error } = await admin.from("event_settings").update({ individual_per_player: n }).eq("id", 1);
  if (error) throw error;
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

async function audience(missionId: number, userIds: string[]) {
  const { error } = await admin
    .from("mission_audience")
    .insert(userIds.map((user_id) => ({ mission_id: missionId, user_id })));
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

async function group(name: string, members: string[]): Promise<number> {
  const { data, error } = await admin.from("groups").insert({ name }).select("id").single();
  if (error) throw error;
  const { error: mErr } = await admin
    .from("group_members")
    .insert(members.map((user_id) => ({ group_id: data.id, user_id })));
  if (mErr) throw mErr;
  return data.id as number;
}

async function missionsOf(userId: string): Promise<number[]> {
  const { data, error } = await admin.from("assignments").select("mission_id").eq("user_id", userId);
  if (error) throw error;
  return data.map((r) => r.mission_id as number).sort((x, y) => x - y);
}

async function assignedGroups(m: number): Promise<number[]> {
  const { data, error } = await admin.from("assignments").select("group_id").eq("mission_id", m);
  if (error) throw error;
  return data.map((r) => r.group_id as number).sort((x, y) => x - y);
}

async function assignmentCount(m: number): Promise<number> {
  const { count, error } = await admin
    .from("assignments")
    .select("id", { count: "exact", head: true })
    .eq("mission_id", m);
  if (error) throw error;
  return count ?? 0;
}

async function checkIn(userId: string) {
  const { error } = await admin
    .from("profiles")
    .update({ checked_in_at: new Date().toISOString() })
    .eq("id", userId);
  if (error) throw error;
}

async function teamOf(userId: string): Promise<number | null> {
  const { data, error } = await admin
    .from("group_members")
    .select("group_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return (data?.group_id as number | undefined) ?? null;
}

const sorted = (ids: number[]) => [...ids].sort((x, y) => x - y);

describe("mission audience in TS assignment", () => {
  beforeEach(async () => {
    await resetDb();
    await clearMissions();
  });

  it("start: except mission never assigned to excluded guest", async () => {
    await perPlayer(2);
    const a = await createGuest("guestA");
    const b = await createGuest("guestB");
    const m1 = await mission();
    const m2 = await mission({ audience: "except" });
    await audience(m2, [a.id]);
    await startMissionsPhase(admin);
    expect(await missionsOf(a.id)).toEqual([m1]);
    expect(await missionsOf(b.id)).toEqual(sorted([m1, m2]));
  });

  it("start: only mission assigned to all chosen, not in random pool, on top of N", async () => {
    await perPlayer(1);
    const a = await createGuest("guestA");
    const b = await createGuest("guestB");
    const m1 = await mission();
    const m2 = await mission({ audience: "only" });
    await audience(m2, [a.id]);
    await startMissionsPhase(admin);
    expect(await missionsOf(a.id)).toEqual(sorted([m1, m2]));
    expect(await missionsOf(b.id)).toEqual([m1]);
  });

  it("start: group except/only filters teams", async () => {
    const a = await createGuest("guestA");
    const b = await createGuest("guestB");
    const c = await createGuest("guestC");
    const team1 = await group("team1", [a.id, b.id]);
    const team2 = await group("team2", [c.id]);
    const all = await mission({ kind: "group" });
    const x = await mission({ kind: "group", audience: "except" });
    await audience(x, [b.id]);
    const y = await mission({ kind: "group", audience: "only" });
    await audience(y, [c.id]);
    await startMissionsPhase(admin);
    expect(await assignedGroups(all)).toEqual(sorted([team1, team2]));
    expect(await assignedGroups(x)).toEqual([team2]);
    expect(await assignedGroups(y)).toEqual([team2]);
  });

  it("late joiner chosen in only mission gets it; excluded late joiner does not get released all-wave mission", async () => {
    await perPlayer(1);
    await createGuest("guestA");
    const chosen = await createGuest("late1", { checkedIn: false });
    const excluded = await createGuest("late2", { checkedIn: false });
    const m1 = await mission();
    const only = await mission({ audience: "only" });
    await audience(only, [chosen.id]);
    const w = await wave();
    const waveExcept = await mission({ wave_id: w, audience: "except" });
    await audience(waveExcept, [excluded.id]);
    const waveOnly = await mission({ wave_id: w, audience: "only" });
    await audience(waveOnly, [chosen.id]);

    await startMissionsPhase(admin);
    const { error } = await admin.rpc("release_wave", { p_wave_id: w });
    if (error) throw error;

    await checkIn(chosen.id);
    await assignLateJoiner(admin, chosen.id);
    await checkIn(excluded.id);
    await assignLateJoiner(admin, excluded.id);

    expect(await missionsOf(chosen.id)).toEqual(sorted([m1, only, waveExcept, waveOnly]));
    expect(await missionsOf(excluded.id)).toEqual([m1]);
  });

  it("late joiner excluded from a team's group mission joins another team (assignLateJoiner)", async () => {
    const a = await createGuest("guestA");
    const c = await createGuest("guestC");
    const d = await createGuest("guestD");
    const b = await createGuest("lateB", { checkedIn: false });
    const team1 = await group("team1", [a.id]);
    const team2 = await group("team2", [c.id, d.id]);
    // X excludes C too, so only team1 holds it.
    const x = await mission({ kind: "group", audience: "except" });
    await audience(x, [b.id, c.id]);
    await startMissionsPhase(admin);
    expect(await assignedGroups(x)).toEqual([team1]);

    await checkIn(b.id);
    await assignLateJoiner(admin, b.id);
    expect(await teamOf(b.id)).toBe(team2);
  });

  it("late joiner excluded from a team's group mission joins another team (start re-run)", async () => {
    const a = await createGuest("guestA");
    const c = await createGuest("guestC");
    const d = await createGuest("guestD");
    const b = await createGuest("lateB", { checkedIn: false });
    const team1 = await group("team1", [a.id]);
    const team2 = await group("team2", [c.id, d.id]);
    const x = await mission({ kind: "group", audience: "except" });
    await audience(x, [b.id, c.id]);
    await startMissionsPhase(admin);
    expect(await assignedGroups(x)).toEqual([team1]);

    await checkIn(b.id);
    await startMissionsPhase(admin);
    expect(await teamOf(b.id)).toBe(team2);
    expect(await assignedGroups(x)).toEqual([team1]);
  });

  it("late joiner falls back to the smallest team when every team conflicts", async () => {
    const a = await createGuest("guestA");
    const b = await createGuest("lateB", { checkedIn: false });
    const team1 = await group("team1", [a.id]);
    const x = await mission({ kind: "group", audience: "except" });
    await audience(x, [b.id]);
    await startMissionsPhase(admin);

    await checkIn(b.id);
    await assignLateJoiner(admin, b.id);
    expect(await teamOf(b.id)).toBe(team1);
  });

  it("late joiner chosen for an only mission of a released random wave gets it", async () => {
    await perPlayer(1);
    await createGuest("guestA");
    await createGuest("guestB");
    const late = await createGuest("late1", { checkedIn: false });
    const other = await createGuest("late2", { checkedIn: false });
    await mission();
    const w = await wave({ target_mode: "random", target_count: 1 });
    const waveAll = await mission({ wave_id: w });
    const waveOnly = await mission({ wave_id: w, audience: "only" });
    await audience(waveOnly, [late.id]);

    await startMissionsPhase(admin);
    const { error } = await admin.rpc("release_wave", { p_wave_id: w });
    if (error) throw error;

    await checkIn(late.id);
    await assignLateJoiner(admin, late.id);
    await checkIn(other.id);
    await assignLateJoiner(admin, other.id);

    const lateMissions = await missionsOf(late.id);
    expect(lateMissions).toContain(waveOnly);
    expect(lateMissions).not.toContain(waveAll);
    const otherMissions = await missionsOf(other.id);
    expect(otherMissions).not.toContain(waveOnly);
    expect(otherMissions).not.toContain(waveAll);
  });

  it("only mission with empty list assigns nothing", async () => {
    await perPlayer(2);
    await createGuest("guestA");
    await createGuest("guestB");
    const m1 = await mission();
    const only = await mission({ audience: "only" });
    const groupOnly = await mission({ kind: "group", audience: "only" });
    await startMissionsPhase(admin);
    expect(await assignmentCount(m1)).toBe(2);
    expect(await assignmentCount(only)).toBe(0);
    expect(await assignmentCount(groupOnly)).toBe(0);
  });
});

describe("setMissionAudienceCore", () => {
  beforeEach(async () => {
    await resetDb();
    await clearMissions();
  });

  async function rows(id: number): Promise<string[]> {
    const { data, error } = await admin.from("mission_audience").select("user_id").eq("mission_id", id);
    if (error) throw error;
    return (data ?? []).map((r) => r.user_id as string).sort();
  }

  it("replaces the list and all clears it", async () => {
    const host = await createGuest("hostH", { host: true });
    const a = await createGuest("guestA");
    const b = await createGuest("guestB");
    const m = await mission();
    expect(await setMissionAudienceCore(host.client, { missionId: m, audience: "only", userIds: [a.id, b.id] })).toEqual({ ok: true });
    expect(await rows(m)).toEqual([a.id, b.id].sort());
    expect(await setMissionAudienceCore(host.client, { missionId: m, audience: "only", userIds: [b.id] })).toEqual({ ok: true });
    expect(await rows(m)).toEqual([b.id]);
    const { data } = await admin.from("missions").select("audience").eq("id", m).single();
    expect(data?.audience).toBe("only");
    expect(await setMissionAudienceCore(host.client, { missionId: m, audience: "all", userIds: [b.id] })).toEqual({ ok: true });
    expect(await rows(m)).toEqual([]);
  });

  it("not_found for specific mission", async () => {
    const host = await createGuest("hostH", { host: true });
    const g = await createGuest("guestA");
    const m = await mission({ kind: "specific", target_user_id: g.id });
    expect(await setMissionAudienceCore(host.client, { missionId: m, audience: "all", userIds: [] })).toEqual({ ok: false, error: "not_found" });
  });

  it("invalid input", async () => {
    const host = await createGuest("hostH", { host: true });
    const m = await mission();
    expect(await setMissionAudienceCore(host.client, { missionId: m, audience: "x" as never, userIds: [] })).toEqual({ ok: false, error: "invalid" });
    expect(await setMissionAudienceCore(host.client, { missionId: m, audience: "only", userIds: ["nope"] })).toEqual({ ok: false, error: "invalid" });
    expect(await setMissionAudienceCore(host.client, { missionId: 1.5, audience: "all", userIds: [] })).toEqual({ ok: false, error: "invalid" });
  });

  it("non-host cannot change audience", async () => {
    const guest = await createGuest("guestA");
    const m = await mission({ audience: "only" });
    await audience(m, [guest.id]);
    await expect(
      setMissionAudienceCore(guest.client, { missionId: m, audience: "all", userIds: [] }),
    ).rejects.toThrow();
    expect(await rows(m)).toEqual([guest.id]);
    const { data } = await admin.from("missions").select("audience").eq("id", m).single();
    expect(data?.audience).toBe("only");
  });

  it("invalid call leaves audience unchanged", async () => {
    const host = await createGuest("hostH", { host: true });
    const a = await createGuest("guestA");
    const m = await mission({ audience: "only" });
    await audience(m, [a.id]);
    expect(await setMissionAudienceCore(host.client, { missionId: m, audience: "x" as never, userIds: [] })).toEqual({ ok: false, error: "invalid" });
    expect(await rows(m)).toEqual([a.id]);
    const { data } = await admin.from("missions").select("audience").eq("id", m).single();
    expect(data?.audience).toBe("only");
  });

  it("ignores ids that are not existing guests (deleted or host)", async () => {
    const host = await createGuest("hostH", { host: true });
    const a = await createGuest("guestA");
    const m = await mission();
    const ghost = crypto.randomUUID();
    expect(
      await setMissionAudienceCore(host.client, { missionId: m, audience: "except", userIds: [a.id, ghost, host.id] }),
    ).toEqual({ ok: true });
    expect(await rows(m)).toEqual([a.id]);
  });

  it("de-duplicates user ids", async () => {
    const host = await createGuest("hostH", { host: true });
    const a = await createGuest("guestA");
    const m = await mission();
    expect(await setMissionAudienceCore(host.client, { missionId: m, audience: "except", userIds: [a.id, a.id] })).toEqual({ ok: true });
    expect(await rows(m)).toEqual([a.id]);
  });
});
