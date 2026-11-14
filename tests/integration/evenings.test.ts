import { beforeEach, describe, expect, it } from "vitest";
import { saveEveningCore } from "../../src/lib/evenings/save";
import { admin, createGuest, resetDb } from "./helpers";

async function scoreTen(userId: string) {
  const { data: m, error: e1 } = await admin
    .from("missions")
    .insert({ kind: "individual", title: "m", points: 10 })
    .select("id")
    .single();
  if (e1) throw e1;
  const { data: a, error: e2 } = await admin
    .from("assignments")
    .insert({ mission_id: m.id, user_id: userId })
    .select("id")
    .single();
  if (e2) throw e2;
  const { data: s, error: e3 } = await admin
    .from("submissions")
    .insert({ assignment_id: a.id, submitted_by: userId })
    .select("id")
    .single();
  if (e3) throw e3;
  const { error: e4 } = await admin.from("submissions").update({ status: "approved" }).eq("id", s.id);
  if (e4) throw e4;
}

describe("saved evenings", () => {
  beforeEach(resetDb);

  it("save stores the nickname", async () => {
    const host = await createGuest("Host", { host: true });
    const a = await createGuest("Anna");
    await createGuest("Bruno");
    await admin.from("profiles").update({ nickname: "Annina" }).eq("id", a.id);
    const res = await saveEveningCore(host.client, { name: "S", eventDate: "2026-11-13" });
    if (!res.ok) throw new Error("save failed");
    const { data } = await admin
      .from("saved_evening_guests")
      .select("display_name, nickname")
      .eq("evening_id", res.id)
      .order("display_name");
    expect(data).toEqual([
      { display_name: "Anna", nickname: "Annina" },
      { display_name: "Bruno", nickname: null },
    ]);
  });

  it("save snapshots guests", async () => {
    const host = await createGuest("Host", { host: true });
    const a = await createGuest("Anna");
    await createGuest("Bruno");
    await createGuest("Carla", { checkedIn: false });
    await scoreTen(a.id);

    const res = await saveEveningCore(host.client, { name: "Festa 2026", eventDate: "2026-11-13" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.guests).toBe(3);

    const { data: ev } = await admin.from("saved_evenings").select("*").eq("id", res.id).single();
    expect(ev?.name).toBe("Festa 2026");
    expect(ev?.event_date).toBe("2026-11-13");
    const { data: rows } = await admin
      .from("saved_evening_guests")
      .select("*")
      .eq("evening_id", res.id)
      .order("rank")
      .order("display_name");
    expect(rows).toHaveLength(3);
    expect(rows!.map((r) => [r.display_name, r.points, r.completed, r.rank])).toEqual([
      ["Anna", 10, 1, 1],
      ["Bruno", 0, 0, 2],
      ["Carla", 0, 0, 2],
    ]);
    expect(rows!.find((r) => r.display_name === "Anna")!.checked_in_at).not.toBeNull();
    expect(rows!.find((r) => r.display_name === "Carla")!.checked_in_at).toBeNull();
  });

  it("snapshot is independent", async () => {
    const host = await createGuest("Host", { host: true });
    const a = await createGuest("Anna");
    const b = await createGuest("Bruno");
    const res = await saveEveningCore(host.client, { name: "S", eventDate: "2026-11-13" });
    if (!res.ok) throw new Error("save failed");
    await scoreTen(a.id);
    await admin.auth.admin.deleteUser(b.id);
    const { data: rows } = await admin
      .from("saved_evening_guests")
      .select("display_name, points, rank")
      .eq("evening_id", res.id)
      .order("display_name");
    expect(rows).toEqual([
      { display_name: "Anna", points: 0, rank: 1 },
      { display_name: "Bruno", points: 0, rank: 1 },
    ]);
  });

  it("invalid input rejected", async () => {
    const host = await createGuest("Host", { host: true });
    for (const input of [
      { name: "", eventDate: "2026-11-13" },
      { name: "   ", eventDate: "2026-11-13" },
      { name: "x".repeat(81), eventDate: "2026-11-13" },
      { name: "S", eventDate: "2026-02-30" },
      { name: "S", eventDate: "13/11/2026" },
      { name: "S", eventDate: "" },
    ]) {
      expect(await saveEveningCore(host.client, input)).toEqual({ ok: false, error: "invalid" });
    }
    const { count } = await admin.from("saved_evenings").select("*", { count: "exact", head: true });
    expect(count).toBe(0);
  });

  it("guests cannot read or write saved evenings", async () => {
    const host = await createGuest("Host", { host: true });
    const a = await createGuest("Anna");
    const res = await saveEveningCore(host.client, { name: "S", eventDate: "2026-11-13" });
    if (!res.ok) throw new Error("save failed");
    const { data: ev } = await a.client.from("saved_evenings").select("*");
    expect(ev ?? []).toEqual([]);
    const { data: gs } = await a.client.from("saved_evening_guests").select("*");
    expect(gs ?? []).toEqual([]);
    const ins = await a.client.from("saved_evenings").insert({ name: "x", event_date: "2026-01-01" });
    expect(ins.error).not.toBeNull();
    // host can read
    const { data: hostEv } = await host.client.from("saved_evenings").select("id");
    expect(hostEv).toHaveLength(1);
  });
});
