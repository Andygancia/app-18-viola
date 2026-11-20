import { beforeEach, describe, expect, it } from "vitest";
import { setCheckedInCore } from "@/lib/guests/manage";
import { PLAN_NOT_GENERATED, assignLateJoiner, startMissionsPhase } from "@/lib/missions/phase";
import { upsertMissionCore } from "@/lib/missions/manage";
import { editPlanRowCore, generatePlanCore, setPlanWindowCore } from "@/lib/plan/manage";
import { admin, createGuest, releaseWholePlan, resetDb, sql } from "./helpers";

// Far from the real clock, so the local pg_cron job (real now()) never touches these rows.
const T = Date.parse("2030-06-01T20:00:00Z");
const at = (minutes: number) => new Date(T + minutes * 60_000).toISOString();
const WINDOW = { start: at(-120), end: at(60) };

type G = Awaited<ReturnType<typeof createGuest>>;

async function mission(fields: Record<string, unknown> = {}): Promise<number> {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind: "individual", title: "Missione", points: 10, ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function planRow(fields: Record<string, unknown>): Promise<number> {
  const { data, error } = await admin
    .from("mission_plan")
    .insert({ target: "user", planned_at: at(0), ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function row(id: number) {
  const { data, error } = await admin.from("mission_plan").select("*").eq("id", id).single();
  if (error) throw error;
  return data as { status: string; released_at: string | null; user_id: string | null };
}

async function release(minutes: number): Promise<number> {
  const { data, error } = await admin.rpc("release_due_plan", { p_now: at(minutes) });
  if (error) throw error;
  return data as number;
}

async function count(table: string, filter: Record<string, unknown> = {}): Promise<number> {
  let q = admin.from(table).select("*", { count: "exact", head: true });
  for (const [k, v] of Object.entries(filter)) q = q.eq(k, v);
  const { count: c, error } = await q;
  if (error) throw error;
  return c ?? 0;
}

async function assignees(missionId: number): Promise<string[]> {
  const { data, error } = await admin.from("assignments").select("user_id").eq("mission_id", missionId);
  if (error) throw error;
  return data.map((r) => r.user_id as string).sort();
}

async function notifs(kind?: string) {
  let q = admin.from("notifications").select("user_id, kind, title, body, url").order("id");
  if (kind) q = q.eq("kind", kind);
  const { data, error } = await q;
  if (error) throw error;
  return data as { user_id: string; kind: string; title: string; body: string; url: string }[];
}

async function setPhase(phase: string) {
  const { error } = await admin.from("event_settings").update({ phase }).eq("id", 1);
  if (error) throw error;
}

async function team(name: string, members: string[]): Promise<number> {
  const { data, error } = await admin.from("groups").insert({ name }).select("id").single();
  if (error) throw error;
  if (members.length > 0) {
    const m = await admin
      .from("group_members")
      .insert(members.map((user_id) => ({ group_id: data.id, user_id })));
    if (m.error) throw m.error;
  }
  return data.id as number;
}

async function checkIn(id: string) {
  const { error } = await admin.from("profiles").update({ checked_in_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

const sorted = (ids: string[]) => [...ids].sort();

/** Seed missions dropped, window set, a plan marked as generated, phase as given. */
async function setup(phase: "arrival" | "missions" = "missions") {
  await admin.from("missions").delete().gte("id", 0);
  await createGuest("host", { host: true });
  // Plan marked generated and phase set last: guests are created first, in arrival, outside any plan.
  const go = async () => {
    const { error } = await admin
      .from("event_settings")
      .update({
        plan_window_start: WINDOW.start,
        plan_window_end: WINDOW.end,
        plan_generated_at: at(-180),
      })
      .eq("id", 1);
    if (error) throw error;
    await setPhase(phase);
  };
  return { go };
}

describe("release_due_plan", () => {
  beforeEach(resetDb);

  it("releases nothing in the arrival phase", async () => {
    const { go } = await setup("arrival");
    const a = await createGuest("anna");
    await go();
    const m = await mission();
    const r = await planRow({ mission_id: m, user_id: a.id, planned_at: at(-5) });
    expect(await release(0)).toBe(0);
    expect((await row(r)).status).toBe("planned");
    expect(await count("assignments")).toBe(0);
    expect(await count("notifications")).toBe(0);
  });

  it("releases a due user row to a present guest, with one notification", async () => {
    const { go } = await setup();
    const a = await createGuest("anna");
    await go();
    const m = await mission({ title: "Balla", duration_minutes: 30 });
    const r = await planRow({ mission_id: m, user_id: a.id, planned_at: at(-5) });
    expect(await release(0)).toBe(1);
    const { data: asg } = await admin.from("assignments").select("*").eq("mission_id", m);
    expect(asg).toHaveLength(1);
    expect(asg![0].user_id).toBe(a.id);
    expect(Date.parse(asg![0].released_at)).toBe(T);
    expect(Date.parse(asg![0].expires_at)).toBe(T + 30 * 60_000);
    const after = await row(r);
    expect(after.status).toBe("released");
    expect(Date.parse(after.released_at!)).toBe(T);
    expect(await notifs("wave_released")).toEqual([
      { user_id: a.id, kind: "wave_released", title: "Nuova missione!", body: "Balla", url: "/missioni" },
    ]);
    // A second run changes nothing.
    expect(await release(1)).toBe(0);
    expect(await count("assignments")).toBe(1);
    expect(await count("notifications", { kind: "wave_released" })).toBe(1);
  });

  it("leaves a row that is not yet due untouched", async () => {
    const { go } = await setup();
    const a = await createGuest("anna");
    await go();
    const m = await mission();
    const r = await planRow({ mission_id: m, user_id: a.id, planned_at: at(10) });
    expect(await release(0)).toBe(0);
    expect((await row(r)).status).toBe("planned");
    expect(await count("assignments")).toBe(0);
  });

  it("reassigns a normal individual row whose target is absent", async () => {
    const { go } = await setup();
    const absent = await createGuest("assente", { checkedIn: false });
    const excluded = await createGuest("escluso");
    const holder = await createGuest("hagia");
    const free = await createGuest("libero");
    const disabled = await createGuest("disabile");
    await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", disabled.id);
    await go();
    const m = await mission({ audience: "except" });
    await admin.from("mission_audience").insert({ mission_id: m, user_id: excluded.id });
    await admin.from("assignments").insert({ mission_id: m, user_id: holder.id });
    const r = await planRow({ mission_id: m, user_id: absent.id, planned_at: at(-1) });
    expect(await release(0)).toBe(1);
    expect(await assignees(m)).toEqual(sorted([holder.id, free.id]));
    const after = await row(r);
    expect(after.status).toBe("released");
    expect(after.user_id).toBe(free.id);
  });

  it("a normal individual row waits when nobody suitable is present", async () => {
    const { go } = await setup();
    const absent = await createGuest("assente", { checkedIn: false });
    await go();
    const m = await mission();
    const r = await planRow({ mission_id: m, user_id: absent.id, planned_at: at(-1) });
    expect(await release(0)).toBe(0);
    expect((await row(r)).status).toBe("waiting");
    // Normal rows are never cancelled at the window end.
    expect(await release(90)).toBe(0);
    expect((await row(r)).status).toBe("waiting");
  });

  it("a specific row waits for its target, fires on check-in, is cancelled after the window", async () => {
    const { go } = await setup();
    const a = await createGuest("anna", { checkedIn: false });
    const b = await createGuest("bruno", { checkedIn: false });
    await createGuest("carla");
    await go();
    const sa = await mission({ kind: "specific", target_user_id: a.id, title: "Per Anna" });
    const sb = await mission({ kind: "specific", target_user_id: b.id, title: "Per Bruno" });
    const ra = await planRow({ mission_id: sa, user_id: a.id, planned_at: at(-10) });
    const rb = await planRow({ mission_id: sb, user_id: b.id, planned_at: at(-10) });
    expect(await release(0)).toBe(0);
    expect((await row(ra)).status).toBe("waiting");
    expect((await row(rb)).status).toBe("waiting");

    await checkIn(a.id);
    expect(await release(5)).toBe(1);
    expect((await row(ra)).status).toBe("released");
    expect(await assignees(sa)).toEqual([a.id]);
    // Specific missions keep their own notification only.
    const forA = (await notifs()).filter((n) => n.user_id === a.id && n.kind !== "missions_started");
    expect(forA.map((n) => n.kind)).toEqual(["specific_mission"]);

    expect(await release(61)).toBe(0);
    expect((await row(rb)).status).toBe("cancelled");
    expect(await count("assignments", { mission_id: sb })).toBe(0);
  });

  it("an 'only' row waits for its listed guest and never goes to someone else", async () => {
    const { go } = await setup();
    const a = await createGuest("anna", { checkedIn: false });
    await createGuest("carla");
    await go();
    const m = await mission({ audience: "only" });
    await admin.from("mission_audience").insert({ mission_id: m, user_id: a.id });
    const r = await planRow({ mission_id: m, user_id: a.id, planned_at: at(-1) });
    expect(await release(0)).toBe(0);
    expect((await row(r)).status).toBe("waiting");
    await checkIn(a.id);
    expect(await release(1)).toBe(1);
    expect(await assignees(m)).toEqual([a.id]);
  });

  it("a group row waits for a present member, then fires for the team", async () => {
    const { go } = await setup();
    const a = await createGuest("anna", { checkedIn: false });
    const b = await createGuest("bruno", { checkedIn: false });
    const c = await createGuest("carla", { checkedIn: false });
    await go();
    const t1 = await team("Squadra 1", [a.id, b.id]);
    const t2 = await team("Squadra 2", [c.id]);
    const g = await mission({ kind: "group", title: "Coro" });
    const r1 = await planRow({ mission_id: g, target: "group", group_id: t1, planned_at: at(-1) });
    const r2 = await planRow({ mission_id: g, target: "group", group_id: t2, planned_at: at(-1) });
    expect(await release(0)).toBe(0);
    expect((await row(r1)).status).toBe("waiting");

    await checkIn(a.id);
    expect(await release(1)).toBe(1);
    expect((await row(r1)).status).toBe("released");
    const { data: asg } = await admin.from("assignments").select("group_id, user_id").eq("mission_id", g);
    expect(asg).toEqual([{ group_id: t1, user_id: null }]);
    const n = await notifs("wave_released");
    expect(sorted(n.map((x) => x.user_id))).toEqual(sorted([a.id, b.id]));
    expect(n[0].body).toBe("Coro");

    // Team 2 never shows up: cancelled after the window end.
    expect(await release(61)).toBe(0);
    expect((await row(r2)).status).toBe("cancelled");
  });

  it("an 'all' row reaches every present eligible allowed guest", async () => {
    const { go } = await setup();
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    const ex = await createGuest("escluso");
    await createGuest("assente", { checkedIn: false });
    await createGuest("porta", { role: "access", checkedIn: true });
    await go();
    const m = await mission({ recipients: "all", audience: "except" });
    await admin.from("mission_audience").insert({ mission_id: m, user_id: ex.id });
    const r = await planRow({ mission_id: m, target: "all", planned_at: at(-1) });
    expect(await release(0)).toBe(2);
    expect(await assignees(m)).toEqual(sorted([a.id, b.id]));
    expect((await row(r)).status).toBe("released");
    expect(sorted((await notifs("wave_released")).map((n) => n.user_id))).toEqual(sorted([a.id, b.id]));
  });

  it("an 'all' row waits when nobody is present", async () => {
    const { go } = await setup();
    await createGuest("assente", { checkedIn: false });
    await go();
    const m = await mission({ recipients: "all" });
    const r = await planRow({ mission_id: m, target: "all", planned_at: at(-1) });
    expect(await release(0)).toBe(0);
    expect((await row(r)).status).toBe("waiting");
  });

  it("a 'random' row reaches exactly N present guests", async () => {
    const { go } = await setup();
    const guests: G[] = [];
    for (let i = 0; i < 5; i++) guests.push(await createGuest(`guest${i}`));
    await go();
    const m = await mission({ recipients: "random", random_count: 2 });
    const r = await planRow({ mission_id: m, target: "random", random_count: 2, planned_at: at(-1) });
    expect(await release(0)).toBe(2);
    const got = await assignees(m);
    expect(got).toHaveLength(2);
    expect(got.every((id) => guests.some((g) => g.id === id))).toBe(true);
    expect((await row(r)).status).toBe("released");
    expect(await count("notifications", { kind: "wave_released" })).toBe(2);
  });

  it("group missions with 'all' and 'random' rows go to teams with a present member", async () => {
    const { go } = await setup();
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    const c = await createGuest("carla", { checkedIn: false });
    await go();
    const t1 = await team("Squadra 1", [a.id]);
    const t2 = await team("Squadra 2", [b.id]);
    await team("Squadra 3", [c.id]);
    const all = await mission({ kind: "group", recipients: "all" });
    const rnd = await mission({ kind: "group", recipients: "random", random_count: 1 });
    await planRow({ mission_id: all, target: "all", planned_at: at(-1) });
    await planRow({ mission_id: rnd, target: "random", random_count: 1, planned_at: at(-1) });
    expect(await release(0)).toBe(3);
    const { data: ga } = await admin.from("assignments").select("group_id").eq("mission_id", all);
    expect(ga!.map((x) => x.group_id).sort()).toEqual([t1, t2].sort());
    const { data: gr } = await admin.from("assignments").select("group_id").eq("mission_id", rnd);
    expect(gr).toHaveLength(1);
    expect([t1, t2]).toContain(gr![0].group_id);
  });

  it("cancels rows of a deactivated or deleted mission", async () => {
    const { go } = await setup();
    const a = await createGuest("anna");
    await go();
    const off = await mission({ active: false });
    const gone = await mission();
    const r1 = await planRow({ mission_id: off, user_id: a.id, planned_at: at(-1) });
    const r2 = await planRow({ mission_id: gone, user_id: a.id, planned_at: at(-1) });
    await admin.from("missions").delete().eq("id", gone);
    expect(await release(0)).toBe(0);
    expect((await row(r1)).status).toBe("cancelled");
    expect((await row(r2)).status).toBe("cancelled");
    expect(await count("assignments")).toBe(0);
    expect(await count("notifications", { kind: "wave_released" })).toBe(0);
  });

  it("two concurrent runs release each row once", async () => {
    const { go } = await setup();
    const guests: G[] = [];
    for (let i = 0; i < 6; i++) guests.push(await createGuest(`guest${i}`));
    await go();
    const ids: number[] = [];
    for (let i = 0; i < 4; i++) ids.push(await mission({ title: `m${i}` }));
    for (const g of guests) for (const m of ids) await planRow({ mission_id: m, user_id: g.id, planned_at: at(-1) });
    const all = await mission({ recipients: "all" });
    await planRow({ mission_id: all, target: "all", planned_at: at(-1) });

    const runs = await Promise.all(
      [0, 1, 2].map(() => admin.rpc("release_due_plan", { p_now: at(0) })),
    );
    for (const r of runs) expect(r.error).toBeNull();
    const total = runs.reduce((s, r) => s + (r.data as number), 0);
    expect(total).toBe(6 * 4 + 6);
    expect(await count("assignments")).toBe(6 * 4 + 6);
    expect(await count("notifications", { kind: "wave_released" })).toBe(6 * 4 + 6);
    expect(await count("mission_plan", { status: "released" })).toBe(6 * 4 + 1);
  });

  it("back to arrival: the next run releases nothing", async () => {
    const { go } = await setup();
    const a = await createGuest("anna");
    await go();
    const m1 = await mission();
    const m2 = await mission();
    await planRow({ mission_id: m1, user_id: a.id, planned_at: at(-1) });
    const r2 = await planRow({ mission_id: m2, user_id: a.id, planned_at: at(5) });
    expect(await release(0)).toBe(1);
    await setPhase("arrival");
    const n = await count("notifications");
    expect(await release(10)).toBe(0);
    expect((await row(r2)).status).toBe("planned");
    expect(await count("assignments")).toBe(1);
    expect(await count("notifications")).toBe(n);
  });

  it("a row that fails does not block the other due rows; it stays planned and is retried", async () => {
    const { go } = await setup();
    const a = await createGuest("anna");
    await go();
    const boom = await mission({ title: "Rotta" });
    const ok = await mission({ title: "Buona" });
    // Earlier row first: without per-row isolation its error would abort the whole run.
    const rBoom = await planRow({ mission_id: boom, user_id: a.id, planned_at: at(-10) });
    const rOk = await planRow({ mission_id: ok, user_id: a.id, planned_at: at(-5) });
    await sql(`
      create or replace function public.test_fail_assignment() returns trigger language plpgsql as $f$
      begin
        if new.mission_id = ${boom} then raise exception 'forced failure'; end if;
        return new;
      end $f$;
      create trigger test_fail_assignment before insert on public.assignments
        for each row execute function public.test_fail_assignment();`);
    try {
      expect(await release(0)).toBe(1);
      expect((await row(rOk)).status).toBe("released");
      expect((await row(rBoom)).status).toBe("planned");
      expect(await assignees(ok)).toEqual([a.id]);
      expect(await assignees(boom)).toEqual([]);
      expect((await notifs("wave_released")).map((n) => n.body)).toEqual(["Buona"]);
    } finally {
      await sql(`drop trigger if exists test_fail_assignment on public.assignments;
        drop function if exists public.test_fail_assignment();`);
    }
    // Next run: the failed row goes through.
    expect(await release(1)).toBe(1);
    expect((await row(rBoom)).status).toBe("released");
    expect(await assignees(boom)).toEqual([a.id]);
  });
});

describe("startMissionsPhase with the plan", () => {
  beforeEach(resetDb);

  async function guestsAndMissions() {
    await admin.from("missions").delete().gte("id", 0);
    await createGuest("host", { host: true });
    const guests: G[] = [];
    for (let i = 0; i < 4; i++) guests.push(await createGuest(`guest${i}`));
    await admin.from("event_settings").update({ individual_per_player: 2, group_size: 2 }).eq("id", 1);
    for (let i = 0; i < 3; i++) await mission({ title: `i${i}` });
    await mission({ kind: "group", title: "g" });
    expect((await setPlanWindowCore(admin, WINDOW.start, WINDOW.end)).error).toBeNull();
    return guests;
  }

  async function dueAndLater() {
    const { data, error } = await admin.from("mission_plan").select("id, planned_at, status");
    if (error) throw error;
    const due = data.filter((r) => Date.parse(r.planned_at) <= T);
    const later = data.filter((r) => Date.parse(r.planned_at) > T);
    return { all: data, due, later };
  }

  it("with no plan: generates one, flips the phase and releases the past-due rows", async () => {
    await guestsAndMissions();
    const summary = await startMissionsPhase(admin, { now: new Date(T) });
    const { data: s } = await admin.from("event_settings").select("*").eq("id", 1).single();
    expect(s.phase).toBe("missions");
    expect(s.plan_generated_at).not.toBeNull();
    expect(summary.players).toBe(4);
    expect(summary.groups).toBe(2);
    const { all, due, later } = await dueAndLater();
    expect(all.length).toBe(4 * 2 + 2);
    expect(due.length).toBeGreaterThan(0);
    expect(due.every((r) => r.status === "released")).toBe(true);
    expect(later.every((r) => r.status === "planned")).toBe(true);
    expect(summary.assignments).toBe(await count("assignments"));
    expect(summary.assignments).toBe(due.length);
    // missions_started still fires once per guest
    expect(await count("notifications", { kind: "missions_started" })).toBe(4);
  });

  it("with a plan: keeps it and releases only the past-due rows", async () => {
    await guestsAndMissions();
    expect((await generatePlanCore(admin, new Date(T - 3 * 3600_000))).error).toBeNull();
    const before = (await dueAndLater()).all.map((r) => r.id).sort();
    const summary = await startMissionsPhase(admin, { now: new Date(T) });
    const { all, due, later } = await dueAndLater();
    expect(all.map((r) => r.id).sort()).toEqual(before);
    expect(due.every((r) => r.status === "released")).toBe(true);
    expect(later.every((r) => r.status === "planned")).toBe(true);
    expect(summary.assignments).toBe(due.length);
    // Running it again releases nothing new.
    expect((await startMissionsPhase(admin, { now: new Date(T) })).assignments).toBe(0);
  });

  it("adds guests missing from the plan (e.g. re-enabled after generation) before starting", async () => {
    const guests = await guestsAndMissions();
    const late = guests[3];
    await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", late.id);
    expect((await generatePlanCore(admin, new Date(T - 3 * 3600_000))).error).toBeNull();
    expect(await count("group_members", { user_id: late.id })).toBe(0);
    expect(await count("mission_plan", { user_id: late.id })).toBe(0);
    await admin.from("profiles").update({ disabled_at: null }).eq("id", late.id);
    const before = await count("mission_plan");
    await startMissionsPhase(admin, { now: new Date(T) });
    expect(await count("group_members", { user_id: late.id })).toBe(1);
    expect(await count("mission_plan", { user_id: late.id })).toBe(2);
    expect(await count("mission_plan")).toBe(before + 2);
    // idempotent: a second start adds nothing
    await startMissionsPhase(admin, { now: new Date(T) });
    expect(await count("mission_plan")).toBe(before + 2);
    expect(await count("group_members")).toBe(4);
  });

  it("the late button never grows the plan for a guest whose rows were handed to others", async () => {
    const guests = await guestsAndMissions();
    const absent = guests[3];
    await admin.from("profiles").update({ checked_in_at: null }).eq("id", absent.id);
    expect((await generatePlanCore(admin, new Date(T - 3 * 3600_000))).error).toBeNull();
    await startMissionsPhase(admin, { now: new Date(T) });
    // What the engine does to an absent guest's normal rows: released to someone present.
    await admin
      .from("mission_plan")
      .update({ status: "released", released_at: at(0), user_id: guests[0].id })
      .eq("user_id", absent.id);
    expect(await count("mission_plan", { user_id: absent.id })).toBe(0);
    const before = await count("mission_plan");
    await startMissionsPhase(admin, { now: new Date(T) });
    await startMissionsPhase(admin, { now: new Date(T) });
    expect(await count("mission_plan", { user_id: absent.id })).toBe(0);
    expect(await count("mission_plan")).toBe(before);
    // A guest with no team is still added.
    const fresh = await createGuest("nuovo");
    await admin.from("mission_plan").delete().eq("user_id", fresh.id);
    await admin.from("group_members").delete().eq("user_id", fresh.id);
    await startMissionsPhase(admin, { now: new Date(T) });
    expect(await count("group_members", { user_id: fresh.id })).toBe(1);
    expect(await count("mission_plan", { user_id: fresh.id })).toBe(2);
    expect(await count("mission_plan")).toBe(before + 2);
  });

  it("refuses to start when leftover assignments block generation; the phase stays arrival", async () => {
    const guests = await guestsAndMissions();
    const { data: m } = await admin.from("missions").select("id").limit(1).single();
    await admin.from("assignments").insert({ mission_id: m!.id, user_id: guests[0].id });
    await expect(startMissionsPhase(admin, { now: new Date(T) })).rejects.toThrow(PLAN_NOT_GENERATED);
    const { data: s } = await admin.from("event_settings").select("phase, plan_generated_at").eq("id", 1).single();
    expect(s).toEqual({ phase: "arrival", plan_generated_at: null });
    expect(await count("assignments")).toBe(1); // only the leftover one
    expect(await count("notifications")).toBe(0);
    expect(await count("mission_plan")).toBe(0);
  });
});

describe("late guests and the plan", () => {
  beforeEach(resetDb);

  async function startedPlan() {
    await admin.from("missions").delete().gte("id", 0);
    await createGuest("host", { host: true });
    for (let i = 0; i < 3; i++) await createGuest(`guest${i}`);
    await admin.from("event_settings").update({ individual_per_player: 2, group_size: 2 }).eq("id", 1);
    for (let i = 0; i < 3; i++) await mission({ title: `i${i}` });
    await mission({ kind: "group", title: "g" });
    expect((await setPlanWindowCore(admin, WINDOW.start, WINDOW.end)).error).toBeNull();
  }

  it("a late guest in the missions phase joins the plan and their due rows fire", async () => {
    await startedPlan();
    await startMissionsPhase(admin, { now: new Date(T) });
    const late = await createGuest("tardivo");
    // Guest creation added them to the plan: a team and their individual rows.
    expect(await count("group_members", { user_id: late.id })).toBe(1);
    const { data: rows } = await admin.from("mission_plan").select("id").eq("user_id", late.id);
    expect(rows).toHaveLength(2);
    // Make one of their rows due, then the late-joiner path releases it at once.
    await admin.from("mission_plan").update({ planned_at: at(-1) }).eq("id", rows![0].id);
    await admin.from("mission_plan").update({ planned_at: at(30) }).eq("id", rows![1].id);
    await assignLateJoiner(admin, late.id, { now: new Date(T) });
    expect((await row(rows![0].id)).status).toBe("released");
    expect((await row(rows![1].id)).status).toBe("planned");
    expect(await count("assignments", { user_id: late.id })).toBe(1);
    // Idempotent: no new rows on a second call.
    await assignLateJoiner(admin, late.id, { now: new Date(T) });
    const { data: again } = await admin.from("mission_plan").select("id").eq("user_id", late.id);
    expect(again).toHaveLength(2);
  });

  it("a guest arriving mid-game gets their waiting specific mission when marked present", async () => {
    // Real clock here: setCheckedInCore uses the database time.
    await admin.from("missions").delete().gte("id", 0);
    await createGuest("host", { host: true });
    await createGuest("presente");
    const late = await createGuest("tardivo", { checkedIn: false });
    const s = await mission({ kind: "specific", target_user_id: late.id, title: "Per te" });
    const now = Date.now();
    await admin
      .from("event_settings")
      .update({
        plan_window_start: new Date(now - 3600_000).toISOString(),
        plan_window_end: new Date(now + 3600_000).toISOString(),
        plan_generated_at: new Date(now - 7200_000).toISOString(),
        phase: "missions",
      })
      .eq("id", 1);
    const r = await planRow({ mission_id: s, user_id: late.id, planned_at: new Date(now - 60_000).toISOString() });
    await admin.rpc("release_due_plan");
    expect((await row(r)).status).toBe("waiting");
    await setCheckedInCore(admin, late.id, true);
    expect((await row(r)).status).toBe("released");
    expect(await assignees(s)).toEqual([late.id]);
  });

  it("golden rule: guest creation and row edits in arrival create no assignments or notifications", async () => {
    await startedPlan();
    expect((await generatePlanCore(admin, new Date(T - 3 * 3600_000))).error).toBeNull();
    const late = await createGuest("tardivo");
    const { data: rows } = await admin.from("mission_plan").select("id").eq("user_id", late.id);
    expect(rows).toHaveLength(2);
    expect(await count("group_members", { user_id: late.id })).toBe(1);
    expect((await editPlanRowCore(admin, rows![0].id, { plannedAt: at(-30) })).error).toBeNull();
    await assignLateJoiner(admin, late.id, { now: new Date(T) });
    expect(await count("assignments")).toBe(0);
    expect(await count("notifications")).toBe(0);
  });
});

describe("specific missions saved while a plan exists", () => {
  beforeEach(resetDb);

  const specific = (target: string, id?: number, title = "Per te") => ({
    id,
    kind: "specific" as const,
    title,
    description: "",
    points: 10,
    requiresPhoto: false,
    targetUserId: target,
    active: true,
  });

  async function specificPushes(missionTitle: string) {
    return (await notifs("specific_mission")).filter((n) => n.body === missionTitle).map((n) => n.user_id);
  }

  async function base() {
    await admin.from("missions").delete().gte("id", 0);
    await createGuest("host", { host: true });
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    const c = await createGuest("carla", { checkedIn: false });
    return { a, b, c };
  }

  it("created in arrival: a plan row, no assignment, no notification", async () => {
    const { a } = await base();
    await mission({ title: "i0" });
    expect((await generatePlanCore(admin, new Date(), Math.random, { allowDefaultWindow: true })).error).toBeNull();
    const res = await upsertMissionCore(admin, specific(a.id));
    if (!res.ok) throw new Error("upsert failed");
    const { data: rows } = await admin.from("mission_plan").select("user_id, status").eq("mission_id", res.id);
    expect(rows).toEqual([{ user_id: a.id, status: "planned" }]);
    expect(await count("assignments")).toBe(0);
    expect(await count("notifications")).toBe(0);
  });

  it("created through upsertMissionCore: the plan row carries the mission points", async () => {
    const { a } = await base();
    await mission({ title: "i0" });
    expect((await generatePlanCore(admin, new Date(), Math.random, { allowDefaultWindow: true })).error).toBeNull();
    const res = await upsertMissionCore(admin, { ...specific(a.id), points: 37 });
    if (!res.ok) throw new Error("upsert failed");
    const { data: rows } = await admin.from("mission_plan").select("points").eq("mission_id", res.id);
    expect(rows).toEqual([{ points: 37 }]);
  });

  it("created mid-game: released now through the plan to a present target, waiting for an absent one", async () => {
    const { a, c } = await base();
    await mission({ title: "i0" });
    await startMissionsPhase(admin);
    const forA = await upsertMissionCore(admin, specific(a.id, undefined, "Per Anna"));
    const forC = await upsertMissionCore(admin, specific(c.id, undefined, "Per Carla"));
    if (!forA.ok || !forC.ok) throw new Error("upsert failed");
    expect(await assignees(forA.id)).toEqual([a.id]);
    expect(await specificPushes("Per Anna")).toEqual([a.id]);
    const { data: ra } = await admin.from("mission_plan").select("status").eq("mission_id", forA.id).single();
    expect(ra!.status).toBe("released");
    expect(await assignees(forC.id)).toEqual([]);
    const { data: rc } = await admin.from("mission_plan").select("status").eq("mission_id", forC.id).single();
    expect(rc!.status).toBe("waiting");
  });

  it("edited mid-game before its time: no early release, no notification", async () => {
    const { a } = await base();
    const s = await mission({ kind: "specific", target_user_id: a.id, title: "Per Anna" });
    await startMissionsPhase(admin); // default window: its row is still to come
    const res = await upsertMissionCore(admin, specific(a.id, s, "Per Anna (corretta)"));
    expect(res.ok).toBe(true);
    expect(await assignees(s)).toEqual([]);
    expect(await count("notifications", { kind: "specific_mission" })).toBe(0);
    const { data: r } = await admin.from("mission_plan").select("status").eq("mission_id", s).single();
    expect(r!.status).toBe("planned");
  });

  it("retargeted mid-game before its time: delivered once, to the new target only", async () => {
    const { a, b } = await base();
    const s = await mission({ kind: "specific", target_user_id: a.id, title: "Per qualcuno" });
    await startMissionsPhase(admin);
    expect((await upsertMissionCore(admin, specific(b.id, s, "Per qualcuno"))).ok).toBe(true);
    expect(await assignees(s)).toEqual([]);
    const { data: rows } = await admin.from("mission_plan").select("user_id, status").eq("mission_id", s);
    expect(rows).toEqual([{ user_id: b.id, status: "planned" }]);
    await releaseWholePlan();
    expect(await assignees(s)).toEqual([b.id]);
    expect(await specificPushes("Per qualcuno")).toEqual([b.id]);
  });

  it("the engine follows a specific mission's current target even if its row was not updated", async () => {
    const { go } = await setup();
    const a = await createGuest("anna");
    const b = await createGuest("bruno");
    await go();
    const s = await mission({ kind: "specific", target_user_id: a.id });
    const r = await planRow({ mission_id: s, user_id: a.id, planned_at: at(-1) });
    await admin.from("missions").update({ target_user_id: b.id }).eq("id", s);
    expect(await release(0)).toBe(1);
    expect(await assignees(s)).toEqual([b.id]);
    expect((await row(r)).user_id).toBe(b.id);
  });
});
