import { beforeEach, describe, expect, it } from "vitest";
import { setMissionAudienceCore } from "@/lib/missions/audience";
import { assignLateJoiner, startMissionsPhase } from "@/lib/missions/phase";
import { admin, createGuest, releaseWholePlan, resetDb, startMissionsNow } from "./helpers";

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

describe("mission audience in the plan and its release", () => {
  beforeEach(async () => {
    await resetDb();
    await clearMissions();
  });

  async function groupIds(): Promise<number[]> {
    const { data, error } = await admin.from("groups").select("id");
    if (error) throw error;
    return data.map((r) => r.id as number).sort((x, y) => x - y);
  }

  it("start: except mission never assigned to excluded guest", async () => {
    await perPlayer(2);
    const a = await createGuest("guestA");
    const b = await createGuest("guestB");
    const m1 = await mission();
    const m2 = await mission({ audience: "except" });
    await audience(m2, [a.id]);
    await startMissionsNow();
    expect(await missionsOf(a.id)).toEqual([m1]);
    expect(await missionsOf(b.id)).toEqual(sorted([m1, m2]));
  });

  it("start: only mission goes to its chosen guest, not in the random pool, and counts toward their points", async () => {
    await perPlayer(1);
    const a = await createGuest("guestA");
    const b = await createGuest("guestB");
    const m1 = await mission();
    const m2 = await mission({ audience: "only" });
    await audience(m2, [a.id]);
    await startMissionsNow();
    // The only mission (same points as m1) fills a's share of the level, so m1 goes to b.
    expect(await missionsOf(a.id)).toEqual([m2]);
    expect(await missionsOf(b.id)).toEqual([m1]);
  });

  it("start: group except/only filters teams", async () => {
    await admin.from("event_settings").update({ group_size: 2 }).eq("id", 1);
    await createGuest("guestA");
    const b = await createGuest("guestB");
    const c = await createGuest("guestC");
    const all = await mission({ kind: "group" });
    const x = await mission({ kind: "group", audience: "except" });
    await audience(x, [b.id]);
    const y = await mission({ kind: "group", audience: "only" });
    await audience(y, [c.id]);
    await startMissionsNow();
    const teams = await groupIds();
    const teamB = (await teamOf(b.id))!;
    const teamC = (await teamOf(c.id))!;
    expect(await assignedGroups(all)).toEqual(teams);
    expect(await assignedGroups(x)).toEqual(teams.filter((t) => t !== teamB));
    expect(await assignedGroups(y)).toEqual([teamC]);
  });

  it("late joiner chosen in only mission gets it; excluded late joiner does not get the except mission", async () => {
    await perPlayer(2);
    await createGuest("guestA");
    const m1 = await mission();
    const exc = await mission({ audience: "except" });
    const only = await mission({ audience: "only" });
    await startMissionsNow();

    // Created after the plan: guest creation adds them to it.
    const chosen = await createGuest("late1", { checkedIn: false });
    const excluded = await createGuest("late2", { checkedIn: false });
    await audience(only, [chosen.id]);
    await audience(exc, [excluded.id]);
    // The audience lists changed after they joined: drop their rows and re-add them.
    await admin.from("mission_plan").delete().in("user_id", [chosen.id, excluded.id]);

    await checkIn(chosen.id);
    await assignLateJoiner(admin, chosen.id);
    await checkIn(excluded.id);
    await assignLateJoiner(admin, excluded.id);
    await releaseWholePlan();

    // The only mission counts toward the level (20): it fills half, one pool mission the rest.
    const got = await missionsOf(chosen.id);
    expect(got).toContain(only);
    expect(got).toHaveLength(2);
    expect(got.filter((id) => id !== only).every((id) => id === m1 || id === exc)).toBe(true);
    expect(await missionsOf(excluded.id)).toEqual([m1]);
  });

  it("late joiner excluded from a team's group mission joins another team", async () => {
    const a = await createGuest("guestA");
    const c = await createGuest("guestC");
    const d = await createGuest("guestD");
    const x = await mission({ kind: "group", audience: "except" });
    await startMissionsPhase(admin);
    // Teams rearranged by hand after generation.
    await admin.from("group_members").delete().gte("group_id", 0);
    await admin.from("groups").delete().gte("id", 0);
    await group("team1", [a.id]);
    const team2 = await group("team2", [c.id, d.id]);

    const b = await createGuest("lateB", { checkedIn: false });
    // X excludes C too, so only team1 holds it. B joins on creation, before the list exists:
    // move B out again and re-run the late-joiner path with the list in place.
    await admin.from("group_members").delete().eq("user_id", b.id);
    await audience(x, [b.id, c.id]);
    await checkIn(b.id);
    await assignLateJoiner(admin, b.id);
    expect(await teamOf(b.id)).toBe(team2);
  });

  it("late joiner falls back to the smallest team when every team conflicts", async () => {
    await createGuest("guestA");
    const x = await mission({ kind: "group", audience: "except" });
    await startMissionsPhase(admin);
    const [team1] = await groupIds();

    const b = await createGuest("lateB", { checkedIn: false });
    await admin.from("group_members").delete().eq("user_id", b.id);
    await audience(x, [b.id]);
    await checkIn(b.id);
    await assignLateJoiner(admin, b.id);
    expect(await teamOf(b.id)).toBe(team1);
  });

  it("only mission with empty list assigns nothing", async () => {
    await perPlayer(2);
    await createGuest("guestA");
    await createGuest("guestB");
    const m1 = await mission();
    const only = await mission({ audience: "only" });
    const groupOnly = await mission({ kind: "group", audience: "only" });
    await startMissionsNow();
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
