import { beforeEach, describe, expect, it } from "vitest";
import {
  contestMalusCore,
  deleteMalusTypeCore,
  hostAssignMalusCore,
  listMalusReportsCore,
  listMalusTypesCore,
  malusTotalsCore,
  mapMalusError,
  myMalusCore,
  myMalusPenaltiesCore,
  reportMalusCore,
  reviewMalusCore,
  upsertMalusTypeCore,
} from "@/lib/malus/manage";
import { admin, createGuest, resetDb } from "./helpers";

type G = Awaited<ReturnType<typeof createGuest>>;

async function setPhase(phase: string) {
  const { error } = await admin.from("event_settings").update({ phase }).eq("id", 1);
  if (error) throw error;
}

async function addType(title: string, points: number, position = 0): Promise<number> {
  const { data, error } = await admin
    .from("malus_types")
    .insert({ title, points, position })
    .select("id")
    .single();
  if (error) throw error;
  return data!.id as number;
}

async function typeCount(): Promise<number> {
  const { count } = await admin.from("malus_types").select("*", { count: "exact", head: true });
  return count ?? 0;
}

describe("malus core", () => {
  let anna: G, bruno: G;

  beforeEach(async () => {
    await resetDb();
    anna = await createGuest("anna");
    bruno = await createGuest("bruno");
    await setPhase("missions");
    await admin.from("notifications").delete().not("id", "is", null);
  });

  it("maps known codes and ignores unknown messages", () => {
    expect(mapMalusError("ERROR: duplicate")).toBe("duplicate");
    expect(mapMalusError("ERROR: too_many")).toBe("too_many");
    expect(mapMalusError("boom")).toBeNull();
  });

  it("upserts, lists in order and deletes types", async () => {
    expect(await upsertMalusTypeCore(admin, { title: " B ", points: 5, position: 2 })).toEqual({ error: null });
    expect(await upsertMalusTypeCore(admin, { title: "A", points: 7, position: 1 })).toEqual({ error: null });
    let types = await listMalusTypesCore(admin);
    expect(types.map((t) => [t.title, t.points, t.position])).toEqual([["A", 7, 1], ["B", 5, 2]]);
    const id = types[0].id;
    expect(await upsertMalusTypeCore(admin, { id, title: "A2", points: 8, position: 3 })).toEqual({ error: null });
    types = await listMalusTypesCore(admin);
    expect(types.map((t) => t.title)).toEqual(["B", "A2"]);
    await deleteMalusTypeCore(admin, id);
    expect((await listMalusTypesCore(admin)).map((t) => t.title)).toEqual(["B"]);
  });

  it("rejects invalid type input before the database", async () => {
    expect(await upsertMalusTypeCore(admin, { title: "x", points: 0, position: 0 })).toEqual({ error: "invalid_points" });
    expect(await upsertMalusTypeCore(admin, { title: "x", points: 1001, position: 0 })).toEqual({ error: "invalid_points" });
    expect(await upsertMalusTypeCore(admin, { title: "  ", points: 5, position: 0 })).toEqual({ error: "invalid_title" });
    expect(await typeCount()).toBe(0);
  });

  it("reports, lists my malus, and maps duplicate", async () => {
    const t = await addType("Telefono", 10);
    expect(await reportMalusCore(anna.client, bruno.id, t, "  a tavola  ")).toEqual({ error: null });
    expect(await reportMalusCore(anna.client, bruno.id, t)).toEqual({ error: "duplicate" });
    const mine = await myMalusCore(bruno.client);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ title: "Telefono", points: 10, note: "a tavola", status: "active" });
    expect(Object.keys(mine[0]).sort()).toEqual(["created_at", "id", "note", "points", "status", "title"]);
  });

  it("whitespace-only note is sent as no note", async () => {
    const t = await addType("Telefono", 10);
    expect(await reportMalusCore(anna.client, bruno.id, t, "   ")).toEqual({ error: null });
    expect((await myMalusCore(bruno.client))[0].note).toBeNull();
  });

  it("contest maps not_contestable on second try", async () => {
    const t = await addType("Telefono", 10);
    await reportMalusCore(anna.client, bruno.id, t);
    const [r] = await myMalusCore(bruno.client);
    expect(await contestMalusCore(bruno.client, r.id)).toEqual({ error: null });
    expect(await contestMalusCore(bruno.client, r.id)).toEqual({ error: "not_contestable" });
  });

  it("listMalusReportsCore exposes contest_note", async () => {
    const t = await addType("Telefono", 10);
    await reportMalusCore(anna.client, bruno.id, t);
    const [r] = await myMalusCore(bruno.client);
    expect(await contestMalusCore(bruno.client, r.id, "nota")).toEqual({ error: null });
    const list = await listMalusReportsCore(admin);
    expect(list[0].contest_note).toBe("nota");
  });

  it("review maps invalid_state; host assign maps no_guests", async () => {
    const t = await addType("Telefono", 10);
    expect(await hostAssignMalusCore(admin, [], t)).toEqual({ error: "no_guests" });
    expect(await hostAssignMalusCore(admin, [anna.id, bruno.id], t, "  x ")).toEqual({ error: null });
    const [r] = await myMalusCore(anna.client);
    expect(await reviewMalusCore(admin, r.id, "confirm")).toEqual({ error: "invalid_state" });
    expect(await reviewMalusCore(admin, r.id, "annul")).toEqual({ error: null });
    expect(await reviewMalusCore(admin, r.id, "annul")).toEqual({ error: "invalid_state" });
  });

  it("lists reports with contested first and null reporter for host-assigned", async () => {
    const t1 = await addType("Uno", 10);
    const t2 = await addType("Due", 5);
    await reportMalusCore(anna.client, bruno.id, t1);
    const [first] = await myMalusCore(bruno.client);
    await contestMalusCore(bruno.client, first.id);
    await hostAssignMalusCore(admin, [anna.id], t2);
    const list = await listMalusReportsCore(admin);
    expect(list.map((r) => r.status)).toEqual(["contested", "active"]);
    expect(list[0]).toMatchObject({
      target_name: "bruno",
      reporter_name: "anna",
      title: "Uno",
    });
    expect(list[0].contested_at).not.toBeNull();
    expect(list[1]).toMatchObject({ target_id: anna.id, reporter_id: null, reporter_name: null, reporter_nickname: null });
  });

  it("filters reports by target", async () => {
    const t = await addType("Uno", 10);
    await reportMalusCore(anna.client, bruno.id, t);
    await hostAssignMalusCore(admin, [anna.id], t);
    const list = await listMalusReportsCore(admin, { targetId: bruno.id });
    expect(list.map((r) => r.target_id)).toEqual([bruno.id]);
  });

  it("computes totals", async () => {
    const t10 = await addType("Dieci", 10);
    const t5 = await addType("Cinque", 5);
    await reportMalusCore(anna.client, bruno.id, t10);
    await reportMalusCore(anna.client, bruno.id, t5);
    const rows = await myMalusCore(bruno.client);
    const r10 = rows.find((r) => r.points === 10)!;
    const r5 = rows.find((r) => r.points === 5)!;
    await contestMalusCore(bruno.client, r10.id);
    await reviewMalusCore(admin, r10.id, "confirm");
    await reviewMalusCore(admin, r5.id, "annul");
    expect(await malusTotalsCore(admin, bruno.id)).toEqual({ received: 10, penalties: 10 });
    expect(await malusTotalsCore(admin, anna.id)).toEqual({ received: 0, penalties: 5 });
  });

  it("myMalusPenaltiesCore lists only the caller's own penalties", async () => {
    const t = await addType("Dieci", 10);
    await reportMalusCore(anna.client, bruno.id, t);
    const [r] = await myMalusCore(bruno.client);
    await reviewMalusCore(admin, r.id, "annul");
    expect(await myMalusPenaltiesCore(anna.client)).toMatchObject([
      { title: "Dieci", points: 10, reason: "false_report" },
    ]);
    expect(await myMalusPenaltiesCore(bruno.client)).toEqual([]);
  });
});
