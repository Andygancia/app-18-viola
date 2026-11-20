import { beforeEach, describe, expect, it } from "vitest";
import {
  addGuestToPlanCore,
  editPlanRowCore,
  generatePlanCore,
  loadPlanCore,
  setPlanWindowCore,
} from "@/lib/plan/manage";
import { admin, createGuest, resetDb } from "./helpers";

const NOW = new Date("2026-11-20T20:00:30Z");
/** Like the automatic generation at game start: falls back to the default window. */
const AUTO = { allowDefaultWindow: true };

async function mission(fields: Record<string, unknown> = {}): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind: "individual", title: "m", points: 10, ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function count(table: string): Promise<number> {
  const { count: c, error } = await admin.from(table).select("*", { count: "exact", head: true });
  if (error) throw error;
  return c ?? 0;
}

async function setup(n = 4) {
  await admin.from("missions").delete().gte("id", 0); // drop the seed missions
  const host = await createGuest("host", { host: true });
  const guests = [];
  for (let i = 0; i < n; i++) guests.push(await createGuest(`guest${i}`, { checkedIn: false }));
  await admin.from("event_settings").update({ group_size: 2, individual_per_player: 2 }).eq("id", 1);
  const ind = [await mission({ title: "i1" }), await mission({ title: "i2" }), await mission({ title: "i3" })];
  const grp = await mission({ kind: "group", title: "g1" });
  return { host, guests, ind, grp };
}

describe("plan cores", () => {
  beforeEach(resetDb);

  it("generate in arrival creates rows and teams but no assignments or notifications", async () => {
    await setup();
    const a = await count("assignments");
    const n = await count("notifications");
    const res = await generatePlanCore(admin, NOW, Math.random, AUTO);
    expect(res.error).toBeNull();
    expect(res.teams).toBe(2);
    expect(res.rows).toBe(4 * 2 + 2);
    expect(await count("mission_plan")).toBe(10);
    expect(await count("groups")).toBe(2);
    expect(await count("group_members")).toBe(4);
    expect(await count("assignments")).toBe(a);
    expect(await count("notifications")).toBe(n);
    const { data: s } = await admin.from("event_settings").select("*").eq("id", 1).single();
    expect(s.plan_generated_at).not.toBeNull();
    expect(s.plan_stale).toBe(false);
    // default window saved: starts at the next whole minute, three hours long
    expect(Date.parse(s.plan_window_start)).toBe(Date.parse("2026-11-20T20:01:00Z"));
    expect(Date.parse(s.plan_window_end)).toBe(Date.parse("2026-11-20T23:01:00Z"));
  });

  it("regenerate replaces everything", async () => {
    await setup();
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: before } = await admin.from("mission_plan").select("id");
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: after } = await admin.from("mission_plan").select("id");
    expect(after!.length).toBe(before!.length);
    const old = new Set(before!.map((r) => r.id));
    expect(after!.every((r) => !old.has(r.id))).toBe(true);
    expect(await count("groups")).toBe(2);
  });

  it("regenerate after a released row is not allowed and changes nothing", async () => {
    await setup();
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: rows } = await admin.from("mission_plan").select("id").order("id");
    await admin.from("mission_plan").update({ status: "released" }).eq("id", rows![0].id);
    const res = await generatePlanCore(admin, NOW, Math.random, AUTO);
    expect(res.error).toBe("already_started");
    await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    expect((await generatePlanCore(admin, NOW, Math.random, AUTO)).error).toBe("wrong_phase");
    const { data: after } = await admin.from("mission_plan").select("id").order("id");
    expect(after).toEqual(rows);
  });

  it("generate is not allowed while leftover assignments exist, and changes nothing", async () => {
    const { guests, ind } = await setup();
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: before } = await admin.from("mission_plan").select("id").order("id");
    const { data: teamsBefore } = await admin.from("groups").select("id").order("id");
    await admin.from("assignments").insert({ mission_id: ind[0], user_id: guests[0].id });
    expect((await generatePlanCore(admin, NOW, Math.random, AUTO)).error).toBe("leftover_assignments");
    const { data: after } = await admin.from("mission_plan").select("id").order("id");
    const { data: teamsAfter } = await admin.from("groups").select("id").order("id");
    expect(after).toEqual(before);
    expect(teamsAfter).toEqual(teamsBefore);
    expect(await count("assignments")).toBe(1);
  });

  it("generate in the missions phase is not allowed", async () => {
    await setup();
    await admin.from("event_settings").update({ phase: "missions" }).eq("id", 1);
    expect((await generatePlanCore(admin, NOW, Math.random, AUTO)).error).toBe("wrong_phase");
    expect(await count("mission_plan")).toBe(0);
  });

  it("includes guests who have not arrived and skips hosts and disabled", async () => {
    const { guests } = await setup(3);
    await admin.from("profiles").update({ disabled_at: NOW.toISOString() }).eq("id", guests[0].id);
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    expect(await count("group_members")).toBe(2);
  });

  it("edits the time, a user recipient and a group recipient", async () => {
    const { guests } = await setup();
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: u } = await admin
      .from("mission_plan")
      .select("id, user_id, mission_id")
      .eq("target", "user")
      .limit(1)
      .single();
    const { data: holders } = await admin.from("mission_plan").select("user_id").eq("mission_id", u!.mission_id);
    const held = new Set(holders!.map((h) => h.user_id));
    const other = guests.find((g) => !held.has(g.id))!.id;
    const t = "2026-11-20T21:07:00.000Z";
    expect(await editPlanRowCore(admin, u!.id, { plannedAt: t, userId: other })).toEqual({ error: null });
    const { data: after } = await admin.from("mission_plan").select("*").eq("id", u!.id).single();
    expect(Date.parse(after.planned_at)).toBe(Date.parse(t));
    expect(after.user_id).toBe(other);

    const { data: g } = await admin.from("mission_plan").select("id, group_id").eq("target", "group").limit(1).single();
    const { data: groups } = await admin.from("groups").select("id");
    const otherG = groups!.find((x) => x.id !== g!.group_id)!.id;
    // the other team's row for the same mission would make the move a duplicate
    await admin.from("mission_plan").delete().eq("target", "group").neq("id", g!.id);
    expect(await editPlanRowCore(admin, g!.id, { groupId: otherG })).toEqual({ error: null });
    const { data: ga } = await admin.from("mission_plan").select("group_id").eq("id", g!.id).single();
    expect(ga!.group_id).toBe(otherG);
    // a user row cannot take a group and vice versa
    expect((await editPlanRowCore(admin, u!.id, { groupId: otherG })).error).toBe("invalid");
    expect((await editPlanRowCore(admin, g!.id, { userId: other })).error).toBe("invalid");
    expect((await editPlanRowCore(admin, u!.id, { plannedAt: "nope" })).error).toBe("invalid");
    expect((await editPlanRowCore(admin, 999999, {})).error).toBe("not_found");
  });

  it("a waiting row moved to a later time is planned again; moved to the past it stays waiting", async () => {
    await setup();
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: r } = await admin.from("mission_plan").select("id").limit(1).single();
    await admin.from("mission_plan").update({ status: "waiting" }).eq("id", r!.id);
    const past = new Date(NOW.getTime() - 60_000).toISOString();
    expect((await editPlanRowCore(admin, r!.id, { plannedAt: past }, NOW)).error).toBeNull();
    const { data: a } = await admin.from("mission_plan").select("status").eq("id", r!.id).single();
    expect(a!.status).toBe("waiting");
    const later = new Date(NOW.getTime() + 600_000).toISOString();
    expect((await editPlanRowCore(admin, r!.id, { plannedAt: later }, NOW)).error).toBeNull();
    const { data: b } = await admin.from("mission_plan").select("status").eq("id", r!.id).single();
    expect(b!.status).toBe("planned");
  });

  it("refuses to edit a released row", async () => {
    await setup();
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: r } = await admin.from("mission_plan").select("id").limit(1).single();
    await admin.from("mission_plan").update({ status: "released" }).eq("id", r!.id);
    expect((await editPlanRowCore(admin, r!.id, { plannedAt: NOW.toISOString() })).error).toBe("not_allowed");
  });

  it("rejects a guest the audience does not allow", async () => {
    const { guests } = await setup(2);
    const only = await mission({ title: "only", audience: "only" });
    await admin.from("mission_audience").insert({ mission_id: only, user_id: guests[0].id });
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: r } = await admin.from("mission_plan").select("id").eq("mission_id", only).single();
    expect((await editPlanRowCore(admin, r!.id, { userId: guests[1].id })).error).toBe("invalid");
    expect((await editPlanRowCore(admin, r!.id, { userId: guests[0].id })).error).toBeNull();
  });

  it("manual generation without a saved window is refused and creates nothing", async () => {
    await setup();
    expect(await generatePlanCore(admin, NOW)).toEqual({ error: "no_window" });
    expect(await count("mission_plan")).toBe(0);
    expect(await count("groups")).toBe(0);
    const { data: s } = await admin.from("event_settings").select("*").eq("id", 1).single();
    expect(s.plan_generated_at).toBeNull();
    expect(s.plan_window_start).toBeNull();
    // with a saved window it works
    expect((await setPlanWindowCore(admin, "2026-11-20T20:00:00Z", "2026-11-20T22:00:00Z")).error).toBeNull();
    expect((await generatePlanCore(admin, NOW)).error).toBeNull();
  });

  it("flags a saved window whose end is already past", async () => {
    await setup(1);
    expect((await loadPlanCore(admin, NOW)).windowPassed).toBe(false); // no window
    await setPlanWindowCore(admin, "2026-11-20T18:00:00Z", "2026-11-20T19:00:00Z");
    expect((await loadPlanCore(admin, NOW)).windowPassed).toBe(true);
    await setPlanWindowCore(admin, "2026-11-20T19:00:00Z", "2026-11-20T23:00:00Z");
    expect((await loadPlanCore(admin, NOW)).windowPassed).toBe(false);
  });

  it("a specific mission's row keeps its recipient: only the time can change", async () => {
    const { guests } = await setup(2);
    const spec = await mission({ kind: "specific", title: "Per te", target_user_id: guests[0].id });
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: r } = await admin.from("mission_plan").select("id, user_id").eq("mission_id", spec).single();
    expect(r!.user_id).toBe(guests[0].id);
    expect((await editPlanRowCore(admin, r!.id, { userId: guests[1].id })).error).toBe("invalid");
    const t = "2026-11-20T21:30:00.000Z";
    expect((await editPlanRowCore(admin, r!.id, { plannedAt: t })).error).toBeNull();
    const { data: after } = await admin.from("mission_plan").select("user_id, planned_at").eq("id", r!.id).single();
    expect(after!.user_id).toBe(guests[0].id);
    expect(Date.parse(after!.planned_at)).toBe(Date.parse(t));
    const view = await loadPlanCore(admin, NOW);
    expect(view.rows.find((x) => x.id === r!.id)!.canChangeRecipient).toBe(false);
    expect(view.rows.filter((x) => x.target === "group").every((x) => x.canChangeRecipient)).toBe(true);
    expect(
      view.rows.filter((x) => x.target === "user" && x.missionId !== spec).every((x) => x.canChangeRecipient),
    ).toBe(true);
  });

  it("a group row cannot move to a team the audience excludes", async () => {
    const { guests } = await setup(4);
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: teams } = await admin.from("group_members").select("group_id, user_id");
    const teamOf = (u: string) => teams!.find((t) => t.user_id === u)!.group_id as number;
    // a group mission excluding a member of one team, added after generation
    const excluded = guests[0].id;
    const except = await mission({ kind: "group", title: "gx", audience: "except" });
    await admin.from("mission_audience").insert({ mission_id: except, user_id: excluded });
    const other = [...new Set(teams!.map((t) => t.group_id as number))].find((g) => g !== teamOf(excluded))!;
    const { data: r } = await admin
      .from("mission_plan")
      .insert({ mission_id: except, target: "group", group_id: other, planned_at: NOW.toISOString() })
      .select("id")
      .single();
    expect((await editPlanRowCore(admin, r!.id, { groupId: teamOf(excluded) })).error).toBe("invalid");
    const { data: after } = await admin.from("mission_plan").select("group_id").eq("id", r!.id).single();
    expect(after!.group_id).toBe(other);
  });

  it("a group row cannot move to a team that already holds the mission", async () => {
    const { grp } = await setup(4);
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: rows } = await admin.from("mission_plan").select("id, group_id").eq("mission_id", grp).order("id");
    expect(rows).toHaveLength(2);
    expect((await editPlanRowCore(admin, rows![0].id, { groupId: rows![1].group_id })).error).toBe("duplicate");
    // an assignment already held also counts (a cancelled row does not)
    await admin.from("mission_plan").update({ status: "cancelled" }).eq("id", rows![1].id);
    await admin.from("assignments").insert({ mission_id: grp, group_id: rows![1].group_id });
    expect((await editPlanRowCore(admin, rows![0].id, { groupId: rows![1].group_id })).error).toBe("duplicate");
    await admin.from("assignments").delete().eq("mission_id", grp);
    expect((await editPlanRowCore(admin, rows![0].id, { groupId: rows![1].group_id })).error).toBeNull();
  });

  it("validates the window", async () => {
    await setup(1);
    expect(await setPlanWindowCore(admin, "2026-11-20T21:00:00Z", "2026-11-20T20:00:00Z")).toEqual({ error: "invalid" });
    expect((await setPlanWindowCore(admin, "2026-11-20T21:00:00Z", "2026-11-20T21:00:00Z")).error).toBe("invalid");
    expect((await setPlanWindowCore(admin, "x", "2026-11-20T21:00:00Z")).error).toBe("invalid");
    expect((await setPlanWindowCore(admin, "2026-11-20T21:00:00Z", null)).error).toBe("invalid");
    expect((await setPlanWindowCore(admin, "2026-11-20T20:00:00Z", "2026-11-20T22:00:00Z")).error).toBeNull();
    const { data: s } = await admin.from("event_settings").select("*").eq("id", 1).single();
    expect(Date.parse(s.plan_window_end)).toBe(Date.parse("2026-11-20T22:00:00Z"));
    // a saved window is used by generate
    await generatePlanCore(admin, NOW);
    const { data: rows } = await admin.from("mission_plan").select("planned_at");
    for (const r of rows!) {
      expect(Date.parse(r.planned_at)).toBeGreaterThanOrEqual(Date.parse("2026-11-20T20:00:00Z"));
      expect(Date.parse(r.planned_at)).toBeLessThanOrEqual(Date.parse("2026-11-20T22:00:00Z"));
    }
    expect((await setPlanWindowCore(admin, null, null)).error).toBeNull();
  });

  it("a late guest joins the smallest team and gets individual rows, no assignments", async () => {
    await setup(3);
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const late = await createGuest("late", { checkedIn: false });
    // guest creation already added them to the plan: reset that so the guest is really late
    await admin.from("mission_plan").delete().eq("user_id", late.id);
    await admin.from("group_members").delete().eq("user_id", late.id);
    const a = await count("assignments");
    const n = await count("notifications");
    const later = new Date("2026-11-20T21:00:00Z");
    await addGuestToPlanCore(admin, late.id, later);
    const { data: gm } = await admin.from("group_members").select("group_id").eq("user_id", late.id).single();
    const { data: sizes } = await admin.from("group_members").select("group_id");
    const size = (id: number) => sizes!.filter((s) => s.group_id === id).length;
    const all = [...new Set(sizes!.map((s) => s.group_id))];
    // team sizes were 2 and 1: the guest joined the one of size 1, now 2
    expect(size(gm!.group_id)).toBe(2);
    expect(all.every((id) => size(id) === 2)).toBe(true);
    const { data: rows } = await admin.from("mission_plan").select("*").eq("user_id", late.id);
    expect(rows!.length).toBe(2);
    for (const r of rows!) {
      expect(r.target).toBe("user");
      expect(Date.parse(r.planned_at)).toBeGreaterThanOrEqual(later.getTime());
      expect(Date.parse(r.planned_at)).toBeLessThanOrEqual(Date.parse("2026-11-20T23:01:00Z"));
    }
    expect(await count("assignments")).toBe(a);
    expect(await count("notifications")).toBe(n);
    // idempotent
    await addGuestToPlanCore(admin, late.id, later);
    const { data: again } = await admin.from("mission_plan").select("id").eq("user_id", late.id);
    expect(again!.length).toBe(2);
  });

  it("does nothing for a late guest when no plan exists", async () => {
    await setup(1);
    const late = await createGuest("late", { checkedIn: false });
    await addGuestToPlanCore(admin, late.id, NOW);
    expect(await count("mission_plan")).toBe(0);
  });

  it("loadPlanCore returns labels and counts", async () => {
    const { guests, grp } = await setup();
    await admin.from("profiles").update({ nickname: "Zio" }).eq("id", guests[0].id);
    await mission({ title: "tutti", recipients: "all" });
    await mission({ title: "caso", recipients: "random", random_count: 2 });
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: rows } = await admin.from("mission_plan").select("id, status").order("id");
    await admin.from("mission_plan").update({ status: "released" }).eq("id", rows![0].id);
    await admin.from("mission_plan").update({ status: "cancelled" }).eq("id", rows![1].id);
    await admin.from("mission_plan").update({ status: "waiting" }).eq("id", rows![2].id);
    const view = await loadPlanCore(admin);
    expect(view.phase).toBe("arrival");
    expect(view.stale).toBe(false);
    expect(view.locked).toBe(true);
    expect(view.counts).toEqual({
      total: rows!.length,
      scheduled: rows!.length - 2,
      planned: rows!.length - 3,
      waiting: 1,
      released: 1,
      cancelled: 1,
    });
    expect(view.rows.some((r) => r.recipientLabel === "Tutti" && r.missionTitle === "tutti")).toBe(true);
    expect(view.rows.some((r) => r.recipientLabel === "2 a caso")).toBe(true);
    expect(view.rows.some((r) => r.recipientLabel === "Squadra 1" && r.missionId === grp)).toBe(true);
    expect(view.rows.some((r) => r.recipientLabel === "guest0 (Zio)")).toBe(true);
    expect(view.teams.map((t) => t.name)).toEqual(["Squadra 1", "Squadra 2"]);
    expect(view.teams.flatMap((t) => t.members.map((m) => m.label))).toContain("guest0 (Zio)");
    expect(view.window.start).not.toBeNull();
  });

  it("loadPlanCore reports achievable points per guest", async () => {
    const { guests } = await setup();
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: settings } = await admin.from("event_settings").select("plan_points_level").eq("id", 1).single();
    const { data: rows } = await admin.from("mission_plan").select("user_id, points, status").eq("target", "user");
    const view = await loadPlanCore(admin);
    expect(view.points.level).toBe(settings!.plan_points_level);
    expect(view.points.guests.map((g) => g.id).sort()).toEqual(guests.map((g) => g.id).sort());
    for (const g of view.points.guests) {
      const expected = rows!
        .filter((r) => r.user_id === g.id && r.status !== "cancelled")
        .reduce((sum, r) => sum + (r.points ?? 0), 0);
      expect(g.points).toBe(expected);
    }
    const labels = view.points.guests.map((g) => g.label);
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b, "it")));
  });

  it("a user row cannot move to a guest who already holds the mission", async () => {
    const { guests } = await setup();
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const { data: u } = await admin
      .from("mission_plan")
      .select("id, mission_id, user_id")
      .eq("target", "user")
      .limit(1)
      .single();
    await admin.from("mission_plan").delete().eq("mission_id", u!.mission_id).neq("id", u!.id);
    const other = guests.find((g) => g.id !== u!.user_id)!.id;
    const t = "2026-11-20T21:07:00.000Z";
    // other already has a planned row for the same mission
    const { data: dup, error: dErr } = await admin
      .from("mission_plan")
      .insert({ mission_id: u!.mission_id, target: "user", user_id: other, planned_at: t, points: 10 })
      .select("id")
      .single();
    if (dErr) throw dErr;
    expect(await editPlanRowCore(admin, u!.id, { userId: other })).toEqual({ error: "duplicate" });
    // a cancelled duplicate does not block
    await admin.from("mission_plan").update({ status: "cancelled" }).eq("id", dup!.id);
    expect(await editPlanRowCore(admin, u!.id, { userId: other })).toEqual({ error: null });
    // an existing assignment blocks too
    const { data: u2 } = await admin
      .from("mission_plan")
      .select("id, mission_id, user_id")
      .eq("target", "user")
      .neq("id", u!.id)
      .neq("status", "cancelled")
      .limit(1)
      .single();
    await admin.from("mission_plan").delete().eq("mission_id", u2!.mission_id).neq("id", u2!.id);
    const third = guests.find((g) => g.id !== u2!.user_id)!.id;
    const { error: aErr } = await admin.from("assignments").insert({ mission_id: u2!.mission_id, user_id: third });
    if (aErr) throw aErr;
    expect(await editPlanRowCore(admin, u2!.id, { userId: third })).toEqual({ error: "duplicate" });
  });

  it("loadPlanCore points ignore cancelled rows and rows of deleted missions", async () => {
    const { guests } = await setup();
    await generatePlanCore(admin, NOW, Math.random, AUTO);
    const before = await loadPlanCore(admin);
    expect(before.points.guests.some((g) => g.points > 0)).toBe(true);
    const pts = (v: typeof before, id: string) => v.points.guests.find((g) => g.id === id)!.points;

    const { data: rows } = await admin
      .from("mission_plan")
      .select("id, user_id, points, mission_id")
      .eq("target", "user")
      .order("id");
    const cancelled = rows![0];
    const orphanMission = rows!.find((r) => r.mission_id !== cancelled.mission_id)!.mission_id as number;
    const expected = (skipOrphan: boolean) =>
      new Map(
        guests.map((g) => [
          g.id,
          rows!
            .filter((r) => r.user_id === g.id && r.id !== cancelled.id && !(skipOrphan && r.mission_id === orphanMission))
            .reduce((a, r) => a + r.points, 0),
        ]),
      );

    await admin.from("mission_plan").update({ status: "cancelled" }).eq("id", cancelled.id);
    const mid = await loadPlanCore(admin);
    for (const [id, p] of expected(false)) expect(pts(mid, id)).toBe(p);
    expect(pts(mid, cancelled.user_id)).toBeLessThan(pts(before, cancelled.user_id));

    await admin.from("missions").delete().eq("id", orphanMission);
    const after = await loadPlanCore(admin);
    for (const [id, p] of expected(true)) expect(pts(after, id)).toBe(p);
  });

  describe("duel rows", () => {
    async function duelSetup() {
      const ctx = await setup(4);
      const duel = await mission({ kind: "duel", title: "duello" });
      await generatePlanCore(admin, NOW, Math.random, AUTO);
      const { data: row } = await admin.from("mission_plan").select("*").eq("mission_id", duel).single();
      return { ...ctx, duel, row: row! };
    }

    it("generated duel rows keep both duellists", async () => {
      const { row } = await duelSetup();
      expect(row.target).toBe("duel");
      expect(row.user_id).not.toBeNull();
      expect(row.user2_id).not.toBeNull();
      expect(row.user2_id).not.toBe(row.user_id);
    });

    it("plan view labels a duel row 'A vs B'", async () => {
      const { row } = await duelSetup();
      const { data: ps } = await admin.from("profiles").select("id, display_name").in("id", [row.user_id, row.user2_id]);
      const name = (id: string) => ps!.find((p) => p.id === id)!.display_name;
      const view = await loadPlanCore(admin, NOW);
      const v = view.rows.find((r) => r.id === row.id)!;
      expect(v.recipientLabel).toBe(`${name(row.user_id)} vs ${name(row.user2_id)}`);
      expect(v.userId2).toBe(row.user2_id);
      expect(v.canChangeRecipient).toBe(true);
      expect(v.allowedGuests!.length).toBe(4);
      await admin.from("profiles").delete().eq("id", row.user2_id);
      const gone = (await loadPlanCore(admin, NOW)).rows.find((r) => r.id === row.id)!;
      expect(gone.recipientLabel.endsWith(" vs Ospite rimosso")).toBe(true);
    });

    it("edit changes either duellist", async () => {
      const { row, guests } = await duelSetup();
      const c = guests.find((g) => g.id !== row.user_id && g.id !== row.user2_id)!.id;
      expect(await editPlanRowCore(admin, row.id, { userId2: c })).toEqual({ error: null });
      const { data: a } = await admin.from("mission_plan").select("user_id, user2_id").eq("id", row.id).single();
      expect(a).toEqual({ user_id: row.user_id, user2_id: c });
      expect(await editPlanRowCore(admin, row.id, { userId: row.user2_id })).toEqual({ error: null });
      const { data: b } = await admin.from("mission_plan").select("user_id, user2_id").eq("id", row.id).single();
      expect(b).toEqual({ user_id: row.user2_id, user2_id: c });
    });

    it("edit refuses the same person twice", async () => {
      const { row } = await duelSetup();
      expect((await editPlanRowCore(admin, row.id, { userId2: row.user_id })).error).toBe("invalid");
      expect((await editPlanRowCore(admin, row.id, { userId: row.user2_id })).error).toBe("invalid");
      // swapping both at once is fine
      expect(
        (await editPlanRowCore(admin, row.id, { userId: row.user2_id, userId2: row.user_id })).error,
      ).toBeNull();
      const { data: a } = await admin.from("mission_plan").select("user_id, user2_id").eq("id", row.id).single();
      expect(a).toEqual({ user_id: row.user2_id, user2_id: row.user_id });
    });

    it("edit refuses a guest the audience does not allow", async () => {
      const { row, guests, duel } = await duelSetup();
      const c = guests.find((g) => g.id !== row.user_id && g.id !== row.user2_id)!.id;
      await admin.from("missions").update({ audience: "only" }).eq("id", duel);
      await admin.from("mission_audience").insert([
        { mission_id: duel, user_id: row.user_id },
        { mission_id: duel, user_id: row.user2_id },
      ]);
      expect((await editPlanRowCore(admin, row.id, { userId2: c })).error).toBe("invalid");
    });

    it("edit refuses userId2 on a non-duel row", async () => {
      const { guests } = await duelSetup();
      const { data: u } = await admin.from("mission_plan").select("id").eq("target", "user").limit(1).single();
      expect((await editPlanRowCore(admin, u!.id, { userId2: guests[0].id })).error).toBe("invalid");
    });
  });
});
