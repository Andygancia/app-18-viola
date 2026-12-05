import { beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, resetDb } from "./helpers";

type G = Awaited<ReturnType<typeof createGuest>>;

async function setPhase(phase: string) {
  const { error } = await admin.from("event_settings").update({ phase }).eq("id", 1);
  if (error) throw error;
}

async function addType(title = "Telefono a tavola", points = 10): Promise<number> {
  const { data, error } = await admin.from("malus_types").insert({ title, points }).select("id").single();
  if (error) throw error;
  return data!.id as number;
}

async function reportCount(): Promise<number> {
  const { count } = await admin.from("malus_reports").select("*", { count: "exact", head: true });
  return count ?? 0;
}

async function penaltyCount(): Promise<number> {
  const { count } = await admin.from("malus_penalties").select("*", { count: "exact", head: true });
  return count ?? 0;
}

async function points(g: G): Promise<number> {
  const { data } = await g.client.rpc("my_points");
  return data as number;
}

async function firstReportId(): Promise<number> {
  const { data } = await admin.from("malus_reports").select("id").order("id").limit(1).single();
  return data!.id as number;
}

describe("malus sql", () => {
  let anna: G, bruno: G, carla: G;
  let t: number;

  beforeEach(async () => {
    await resetDb();
    anna = await createGuest("anna");
    bruno = await createGuest("bruno");
    carla = await createGuest("carla");
    await setPhase("missions");
    await admin.from("notifications").delete().not("id", "is", null); // avviso di inizio missioni
    t = await addType();
  });

  it("report applies at once and notifies the target anonymously", async () => {
    expect((await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t })).error).toBeNull();
    expect(await points(bruno)).toBe(-10);
    const { data: n } = await bruno.client.from("notifications").select("kind, title, body, url");
    expect(n).toEqual([{ kind: "malus", title: "MALUS", body: "-10 punti · Telefono a tavola", url: "/malus" }]);
  });

  it("rejects outside missions phase", async () => {
    for (const phase of ["arrival", "finished"]) {
      await setPhase(phase);
      const r = await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t });
      expect(r.error?.message).toContain("not_missions_phase");
    }
    expect(await reportCount()).toBe(0);
  });

  it("rejects self report", async () => {
    const r = await anna.client.rpc("report_malus", { p_target: anna.id, p_malus_type: t });
    expect(r.error?.message).toContain("self_report");
  });

  it("rejects disabled, access and host targets", async () => {
    const disabled = await createGuest("dina");
    await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", disabled.id);
    const access = await createGuest("qr", { role: "access" });
    const host = await createGuest("host", { host: true });
    for (const bad of [disabled.id, access.id, host.id]) {
      const r = await anna.client.rpc("report_malus", { p_target: bad, p_malus_type: t });
      expect(r.error?.message).toContain("invalid_guest");
    }
    expect(await reportCount()).toBe(0);
  });

  it("rejects unknown malus type and 201-char note", async () => {
    const r1 = await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: 999999 });
    expect(r1.error?.message).toContain("invalid_malus");
    const r2 = await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t, p_note: "x".repeat(201) });
    expect(r2.error?.message).toContain("note_too_long");
    const r3 = await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t, p_note: "x".repeat(200) });
    expect(r3.error).toBeNull();
  });

  it("blocks the same target+type within 5 minutes, allows other type or after annul", async () => {
    const t2 = await addType("Altro", 5);
    const a = { p_target: bruno.id, p_malus_type: t };
    expect((await anna.client.rpc("report_malus", a)).error).toBeNull();
    expect((await anna.client.rpc("report_malus", a)).error?.message).toContain("duplicate");
    expect((await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t2 })).error).toBeNull();
    const first = await firstReportId();
    expect((await admin.rpc("review_malus", { p_report: first, p_decision: "annul" })).error).toBeNull();
    expect((await anna.client.rpc("report_malus", a)).error).toBeNull();
    expect((await carla.client.rpc("report_malus", a)).error?.message).toContain("duplicate");
    await admin
      .from("malus_reports")
      .update({ created_at: new Date(Date.now() - 11 * 60_000).toISOString() })
      .eq("malus_type_id", t);
    expect((await anna.client.rpc("report_malus", a)).error).toBeNull();
  });

  it("concurrent duplicate reports create one row", async () => {
    const a = { p_target: bruno.id, p_malus_type: t };
    const r = await Promise.all([anna.client.rpc("report_malus", a), carla.client.rpc("report_malus", a)]);
    expect(r.filter((x) => x.error === null)).toHaveLength(1);
    expect(await reportCount()).toBe(1);
  });

  it("fourth report in 10 minutes is refused", async () => {
    const types = [t, await addType("Due", 5), await addType("Tre", 5)];
    for (const ty of types) {
      expect((await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: ty })).error).toBeNull();
    }
    const r = await anna.client.rpc("report_malus", { p_target: carla.id, p_malus_type: t });
    expect(r.error?.message).toContain("too_many");
    expect(await reportCount()).toBe(3);
    // altri segnalanti non sono toccati
    expect((await bruno.client.rpc("report_malus", { p_target: carla.id, p_malus_type: t })).error).toBeNull();
  });

  it("parallel reports cannot beat the limit", async () => {
    const t2 = await addType("Due", 5);
    const pairs = [
      { p_target: bruno.id, p_malus_type: t },
      { p_target: bruno.id, p_malus_type: t2 },
      { p_target: carla.id, p_malus_type: t },
      { p_target: carla.id, p_malus_type: t2 },
      { p_target: (await createGuest("dario")).id, p_malus_type: t },
    ];
    const r = await Promise.all(pairs.map((a) => anna.client.rpc("report_malus", a)));
    expect(r.filter((x) => x.error === null)).toHaveLength(3);
    expect(r.filter((x) => x.error?.message.includes("too_many"))).toHaveLength(2);
    const { count } = await admin.from("malus_reports").select("*", { count: "exact", head: true }).eq("reporter_id", anna.id);
    expect(count).toBe(3);
  });

  it("limit frees after 10 minutes", async () => {
    const types = [t, await addType("Due", 5), await addType("Tre", 5)];
    for (const ty of types) await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: ty });
    expect((await anna.client.rpc("report_malus", { p_target: carla.id, p_malus_type: t })).error?.message).toContain("too_many");
    await admin
      .from("malus_reports")
      .update({ created_at: new Date(Date.now() - 11 * 60_000).toISOString() })
      .eq("reporter_id", anna.id);
    expect((await anna.client.rpc("report_malus", { p_target: carla.id, p_malus_type: t })).error).toBeNull();
  });

  it("guests cannot read reports, penalties or reporter", async () => {
    await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t });
    for (const table of ["malus_reports", "malus_penalties"]) {
      const r = await bruno.client.from(table).select("*");
      expect(r.error !== null || (r.data ?? []).length === 0).toBe(true);
    }
    const { data } = await bruno.client.rpc("my_malus");
    expect(data).toHaveLength(1);
    expect(Object.keys(data[0]).sort()).toEqual(["created_at", "id", "note", "points", "status", "title"]);
  });

  it("contest: only target, only active, only missions phase", async () => {
    await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t });
    const id = await firstReportId();
    expect((await anna.client.rpc("contest_malus", { p_report: id })).error?.message).toContain("not_found");
    expect((await bruno.client.rpc("contest_malus", { p_report: id })).error).toBeNull();
    const { data } = await admin.from("malus_reports").select("status").eq("id", id).single();
    expect(data!.status).toBe("contested");
    expect((await bruno.client.rpc("contest_malus", { p_report: id })).error?.message).toContain("not_contestable");
    await setPhase("finished");
    expect((await bruno.client.rpc("contest_malus", { p_report: id })).error?.message).toContain("not_missions_phase");
  });

  it("contest stores the trimmed note; blank note is null", async () => {
    const t2 = await addType("Due", 5);
    const t3 = await addType("Tre", 5);
    for (const ty of [t, t2, t3]) {
      expect((await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: ty })).error).toBeNull();
    }
    const { data: rows } = await admin.from("malus_reports").select("id, malus_type_id");
    const idOf = (ty: number) => rows!.find((r) => r.malus_type_id === ty)!.id as number;
    const note = async (id: number) =>
      (await admin.from("malus_reports").select("contest_note").eq("id", id).single()).data!.contest_note;
    expect((await bruno.client.rpc("contest_malus", { p_report: idOf(t), p_note: "  ero in bagno  " })).error).toBeNull();
    expect((await bruno.client.rpc("contest_malus", { p_report: idOf(t2), p_note: "   " })).error).toBeNull();
    expect((await bruno.client.rpc("contest_malus", { p_report: idOf(t3) })).error).toBeNull();
    expect(await note(idOf(t))).toBe("ero in bagno");
    expect(await note(idOf(t2))).toBeNull();
    expect(await note(idOf(t3))).toBeNull();
  });

  it("contest note over 200 chars is rejected", async () => {
    await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t });
    const id = await firstReportId();
    const r = await bruno.client.rpc("contest_malus", { p_report: id, p_note: "x".repeat(201) });
    expect(r.error?.message).toContain("note_too_long");
    const { data } = await admin.from("malus_reports").select("status").eq("id", id).single();
    expect(data!.status).toBe("active");
  });

  it("annul restores target and penalises reporter, once", async () => {
    await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t });
    const id = await firstReportId();
    expect((await admin.rpc("review_malus", { p_report: id, p_decision: "annul" })).error).toBeNull();
    expect(await points(bruno)).toBe(0);
    expect(await points(anna)).toBe(-10);
    expect((await admin.rpc("review_malus", { p_report: id, p_decision: "annul" })).error?.message).toContain("invalid_state");
    expect(await penaltyCount()).toBe(1);
    const { data: pen } = await admin.from("malus_penalties").select("reason, user_id");
    expect(pen).toEqual([{ reason: "false_report", user_id: anna.id }]);
    const { data: nb } = await bruno.client.from("notifications").select("title, body, kind, url").eq("kind", "malus_reviewed");
    expect(nb).toEqual([{ kind: "malus_reviewed", title: "Malus annullato", body: "+10 punti · Telefono a tavola", url: "/malus" }]);
    const { data: na } = await anna.client.from("notifications").select("title, body");
    expect(na).toEqual([{ title: "Segnalazione respinta", body: "-10 punti · Telefono a tavola" }]);
  });

  it("confirm only from contested and penalises the target", async () => {
    await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t });
    const id = await firstReportId();
    expect((await admin.rpc("review_malus", { p_report: id, p_decision: "confirm" })).error?.message).toContain("invalid_state");
    await bruno.client.rpc("contest_malus", { p_report: id });
    expect((await admin.rpc("review_malus", { p_report: id, p_decision: "confirm" })).error).toBeNull();
    expect(await points(bruno)).toBe(-20);
    const { data } = await admin.from("malus_reports").select("status").eq("id", id).single();
    expect(data!.status).toBe("confirmed");
    const { data: n } = await bruno.client.from("notifications").select("title, body").eq("kind", "malus_reviewed");
    expect(n).toEqual([{ title: "Contestazione respinta", body: "-10 punti · Telefono a tavola" }]);
    expect((await admin.rpc("review_malus", { p_report: id, p_decision: "confirm" })).error?.message).toContain("invalid_state");
    expect((await admin.rpc("review_malus", { p_report: id, p_decision: "boh" })).error?.message).toContain("invalid_decision");
    expect((await admin.rpc("review_malus", { p_report: 999999, p_decision: "annul" })).error?.message).toContain("not_found");
  });

  it("host assignment: no reporter, no penalty on annul, contest+confirm still penalises", async () => {
    const r = await admin.rpc("host_assign_malus", { p_user_ids: [bruno.id, carla.id], p_malus_type: t });
    expect(r.error).toBeNull();
    expect(r.data).toBe(2);
    const { data: rows } = await admin.from("malus_reports").select("id, target_id, reporter_id").order("id");
    expect(rows!.every((x) => x.reporter_id === null)).toBe(true);
    expect(await points(bruno)).toBe(-10);
    const [r1, r2] = rows!;
    await admin.rpc("review_malus", { p_report: r1.id, p_decision: "annul" });
    expect(await penaltyCount()).toBe(0);
    const owner = r2.target_id === bruno.id ? bruno : carla;
    await owner.client.rpc("contest_malus", { p_report: r2.id });
    await admin.rpc("review_malus", { p_report: r2.id, p_decision: "confirm" });
    expect(await points(owner)).toBe(-20);
    expect((await admin.rpc("host_assign_malus", { p_user_ids: [], p_malus_type: t })).error?.message).toContain("no_guests");
    expect((await admin.rpc("host_assign_malus", { p_user_ids: [anna.id], p_malus_type: 999999 })).error?.message).toContain("invalid_malus");
    expect((await admin.rpc("host_assign_malus", { p_user_ids: [anna.id], p_malus_type: t, p_note: "x".repeat(201) })).error?.message).toContain("note_too_long");
    const host = await createGuest("host", { host: true });
    expect((await admin.rpc("host_assign_malus", { p_user_ids: [host.id], p_malus_type: t })).error?.message).toContain("invalid_guest");
    expect((await anna.client.rpc("host_assign_malus", { p_user_ids: [bruno.id], p_malus_type: t })).error).not.toBeNull();
    expect((await anna.client.rpc("review_malus", { p_report: r1.id, p_decision: "annul" })).error).not.toBeNull();
  });

  it("review works in finished phase", async () => {
    await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t });
    await setPhase("finished");
    const id = await firstReportId();
    expect((await admin.rpc("review_malus", { p_report: id, p_decision: "annul" })).error).toBeNull();
  });

  it("catalog edits do not change past reports", async () => {
    await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t });
    await admin.from("malus_types").update({ points: 50 }).eq("id", t);
    await admin.from("malus_types").delete().eq("id", t);
    expect(await points(bruno)).toBe(-10);
    const { data } = await bruno.client.rpc("my_malus");
    expect(data[0]).toMatchObject({ title: "Telefono a tavola", points: 10 });
  });

  it("leaderboard subtracts malus and penalties, completed unchanged", async () => {
    const host = await createGuest("host", { host: true });
    const { data: m } = await admin.from("missions").insert({ kind: "individual", title: "m", points: 10 }).select("id").single();
    const { data: as } = await admin.from("assignments").insert({ mission_id: m!.id, user_id: bruno.id }).select("id").single();
    await admin.from("submissions").insert({ assignment_id: as!.id, submitted_by: bruno.id });
    await admin.from("submissions").update({ status: "approved" }).eq("assignment_id", as!.id);
    await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t });
    await bruno.client.rpc("report_malus", { p_target: anna.id, p_malus_type: t });
    await admin.rpc("review_malus", { p_report: await firstReportId(), p_decision: "annul" });
    const { data, error } = await host.client.rpc("leaderboard");
    expect(error).toBeNull();
    const rows = data as { user_id: string; points: number; completed: number }[];
    // bruno: +10 missione, malus annullato (0), penalita' falsa segnalazione di anna non lo riguarda;
    // anna: -10 (malus attivo di bruno) -10 (penalita' per segnalazione annullata) = -20; bruno: 10 + 0 = 10
    expect(rows.find((r) => r.user_id === bruno.id)).toMatchObject({ points: 10, completed: 1 });
    expect(rows.find((r) => r.user_id === anna.id)).toMatchObject({ points: -20, completed: 0 });
    expect(await points(anna)).toBe(-20);
  });

  it("my_malus_penalties: each side sees only its own penalty, nothing about the other party", async () => {
    // false report: anna reports bruno, annulled -> anna penalised
    await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t });
    const first = await firstReportId();
    await admin.rpc("review_malus", { p_report: first, p_decision: "annul" });
    // rejected contest: bruno reports carla, carla contests, host confirms -> carla penalised
    await bruno.client.rpc("report_malus", { p_target: carla.id, p_malus_type: t });
    const { data: second } = await admin.from("malus_reports").select("id").eq("target_id", carla.id).single();
    await carla.client.rpc("contest_malus", { p_report: second!.id });
    await admin.rpc("review_malus", { p_report: second!.id, p_decision: "confirm" });

    const a = await anna.client.rpc("my_malus_penalties");
    expect(a.error).toBeNull();
    expect(a.data).toHaveLength(1);
    expect(a.data[0]).toMatchObject({ title: "Telefono a tavola", points: 10, reason: "false_report" });
    expect(Object.keys(a.data[0]).sort()).toEqual(["created_at", "id", "points", "reason", "title"]);
    const c = await carla.client.rpc("my_malus_penalties");
    expect(c.data).toHaveLength(1);
    expect(c.data[0]).toMatchObject({ points: 10, reason: "rejected_contest" });
    expect((await bruno.client.rpc("my_malus_penalties")).data).toEqual([]);
  });

  it("guests can read the catalog but not write it", async () => {
    const { data } = await anna.client.from("malus_types").select("id, title");
    expect(data).toHaveLength(1);
    expect((await anna.client.from("malus_types").insert({ title: "x", points: 1 })).error).not.toBeNull();
    await anna.client.from("malus_types").update({ points: 99 }).eq("id", t);
    await anna.client.from("malus_types").delete().eq("id", t);
    const { data: row } = await admin.from("malus_types").select("points").eq("id", t).single();
    expect(row!.points).toBe(10);
    const host = await createGuest("host", { host: true });
    expect((await host.client.from("malus_types").insert({ title: "y", points: 2 })).error).toBeNull();
  });

  it("reset clears reports and penalties, keeps catalog", async () => {
    await anna.client.rpc("report_malus", { p_target: bruno.id, p_malus_type: t });
    await admin.rpc("review_malus", { p_report: await firstReportId(), p_decision: "annul" });
    expect((await admin.rpc("reset_evening")).error).toBeNull();
    expect(await reportCount()).toBe(0);
    expect(await penaltyCount()).toBe(0);
    const { count } = await admin.from("malus_types").select("*", { count: "exact", head: true });
    expect(count).toBe(1);
  });
});
