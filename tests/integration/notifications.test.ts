import { beforeEach, describe, expect, it } from "vitest";
import { upsertMissionCore } from "@/lib/missions/manage";
import { startMissionsPhase } from "@/lib/missions/phase";
import { createSubmissionCore } from "@/lib/missions/submit";
import { dispatchNotification } from "@/lib/push/dispatch";
import { admin, createGuest, resetDb } from "./helpers";

type G = Awaited<ReturnType<typeof createGuest>>;

async function setup(n = 4): Promise<{ host: G; guests: G[] }> {
  const host = await createGuest("host", { host: true });
  const guests: G[] = [];
  for (let i = 0; i < n; i++) guests.push(await createGuest(`guest${i}`));
  return { host, guests };
}

async function notifs(kind?: string) {
  let q = admin.from("notifications").select("id, user_id, kind, title, body, url").order("id");
  if (kind) q = q.eq("kind", kind);
  const { data, error } = await q;
  if (error) throw error;
  return data as { id: number; user_id: string; kind: string; title: string; body: string; url: string }[];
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

async function wave(fields: Record<string, unknown> = {}): Promise<number> {
  const { data, error } = await admin
    .from("waves")
    .insert({ name: "Ondata", ...fields })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as number;
}

async function setPhase(phase: string) {
  await admin.from("event_settings").update({ phase }).eq("id", 1);
}

async function assign(row: Record<string, unknown>): Promise<number> {
  const { data, error } = await admin.from("assignments").insert(row).select("id").single();
  if (error) throw error;
  return data.id as number;
}

async function pendingSubmission(assignmentId: number, userId: string): Promise<string> {
  const { data, error } = await admin
    .from("submissions")
    .insert({ assignment_id: assignmentId, submitted_by: userId })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

async function twoGroups(guests: G[]) {
  const ids: number[] = [];
  for (let g = 0; g < 2; g++) {
    const { data } = await admin.from("groups").insert({ name: `G${g}` }).select("id").single();
    ids.push(data!.id as number);
    await admin.from("group_members").insert(
      guests.slice(g * 2, g * 2 + 2).map((x) => ({ group_id: data!.id, user_id: x.id })),
    );
  }
  return ids;
}

describe("notifications", () => {
  beforeEach(resetDb);

  it("missions start notifies every player once", async () => {
    const { host, guests } = await setup(4);
    await startMissionsPhase(admin);
    const rows = await notifs("missions_started");
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set(guests.map((g) => g.id)));
    expect(rows.some((r) => r.user_id === host.id)).toBe(false);
    expect(rows[0].title).toBe("Le missioni sono iniziate!");
    expect(rows[0].body).toBe("Apri l'app per scoprire le tue missioni.");
  });

  it("wave release notifies each recipient once", async () => {
    const { host, guests } = await setup(4);
    await twoGroups(guests);
    await setPhase("missions");
    const w = await wave({ name: "Ondata uno" });
    await mission({ wave_id: w, title: "a" });
    await mission({ wave_id: w, title: "b" });
    await mission({ wave_id: w, kind: "group", title: "g" });
    const { error } = await admin.rpc("release_wave", { p_wave_id: w });
    expect(error).toBeNull();
    const rows = await notifs("wave_released");
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set(guests.map((g) => g.id)));
    expect(rows.some((r) => r.user_id === host.id)).toBe(false);
    expect(rows[0].title).toBe("Nuove missioni: Ondata uno");
    expect(rows[0].body).toBe("Hai nuove missioni da completare.");
    // Releasing again is a no-op.
    await admin.rpc("release_wave", { p_wave_id: w });
    expect(await notifs("wave_released")).toHaveLength(4);
  });

  it("random wave notifies only the chosen players", async () => {
    const { guests } = await setup(5);
    await setPhase("missions");
    const w = await wave({ target_mode: "random", target_count: 2 });
    await mission({ wave_id: w });
    await admin.rpc("release_wave", { p_wave_id: w });
    const { data: a } = await admin.from("assignments").select("user_id");
    const chosen = new Set((a ?? []).map((r) => r.user_id as string));
    expect(chosen.size).toBe(2);
    const rows = await notifs("wave_released");
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.user_id))).toEqual(chosen);
    expect(guests.length).toBe(5);
  });

  it("specific mission after start notifies target", async () => {
    const { guests } = await setup(2);
    await setPhase("arrival");
    const early = await upsertMissionCore(admin, {
      kind: "specific",
      title: "presto",
      description: "",
      points: 5,
      requiresPhoto: false,
      targetUserId: guests[0].id,
      active: true,
    });
    expect(early.ok).toBe(true);
    expect(await notifs("specific_mission")).toHaveLength(0);

    await setPhase("missions");
    const res = await upsertMissionCore(admin, {
      kind: "specific",
      title: "Solo per A",
      description: "",
      points: 5,
      requiresPhoto: false,
      targetUserId: guests[0].id,
      active: true,
    });
    expect(res.ok).toBe(true);
    const rows = await notifs("specific_mission");
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(guests[0].id);
    expect(rows[0].title).toBe("Una missione solo per te");
    expect(rows[0].body).toBe("Solo per A");
  });

  it("a /votazione specific mission notice does not show the token", async () => {
    const { guests } = await setup(2);
    await setPhase("missions");
    const res = await upsertMissionCore(admin, {
      kind: "specific",
      title: "Solo per A /VOTAZIONE  stasera",
      description: "",
      points: 5,
      requiresPhoto: false,
      targetUserId: guests[0].id,
      active: true,
    });
    expect(res.ok).toBe(true);
    const rows = await notifs("specific_mission");
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe("Una missione solo per te");
    expect(rows[0].body).toBe("Solo per A stasera");
  });

  it("notices without /votazione are stored as given", async () => {
    const { guests } = await setup(1);
    const { error } = await admin.rpc("notify_users", {
      p_user_ids: [guests[0].id],
      p_kind: "wave_released",
      p_title: " Titolo  /votazioni ",
      p_body: "-3  punti:  motivo ",
    });
    if (error) throw error;
    const rows = await notifs("wave_released");
    expect(rows.map((r) => [r.title, r.body])).toEqual([[" Titolo  /votazioni ", "-3  punti:  motivo "]]);
  });

  it("a /votazione title in a notice title is stripped too", async () => {
    const { guests } = await setup(1);
    const { error } = await admin.rpc("notify_users", {
      p_user_ids: [guests[0].id],
      p_kind: "wave_released",
      p_title: "Gara /votazione",
      p_body: "Nuova missione!",
    });
    if (error) throw error;
    const rows = await notifs("wave_released");
    expect(rows.map((r) => [r.title, r.body])).toEqual([["Gara", "Nuova missione!"]]);
  });

  async function expiring(guests: G[]): Promise<number> {
    await setPhase("missions");
    const m = await mission({ title: "Scade presto", duration_minutes: 60 });
    const id = await assign({ mission_id: m, user_id: guests[0].id });
    await admin
      .from("assignments")
      .update({
        released_at: new Date(Date.now() - 30 * 60_000).toISOString(),
        expires_at: new Date(Date.now() + 4.5 * 60_000).toISOString(),
      })
      .eq("id", id);
    return id;
  }

  it("expiry reminder sent once", async () => {
    const { guests } = await setup(2);
    await expiring(guests);
    await admin.rpc("send_expiry_reminders");
    await admin.rpc("send_expiry_reminders");
    const rows = await notifs("expiry_reminder");
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(guests[0].id);
    expect(rows[0].title).toBe("Mancano 5 minuti!");
    expect(rows[0].body).toBe("Scade presto");
  });

  it("no reminder after the party is finished or for inactive missions", async () => {
    const { guests } = await setup(2);
    const id = await expiring(guests);
    await setPhase("finished");
    await admin.rpc("send_expiry_reminders");
    expect(await notifs("expiry_reminder")).toHaveLength(0);
    await setPhase("missions");
    await admin.from("missions").update({ active: false }).eq("title", "Scade presto");
    await admin.rpc("send_expiry_reminders");
    expect(await notifs("expiry_reminder")).toHaveLength(0);
    expect(id).toBeGreaterThan(0);
  });

  it("reminder window is anything up to 5 minutes left, but not already expired", async () => {
    const { guests } = await setup(2);
    const id = await expiring(guests);
    await admin
      .from("assignments")
      .update({ expires_at: new Date(Date.now() + 2 * 60_000).toISOString() })
      .eq("id", id);
    await admin.rpc("send_expiry_reminders");
    expect(await notifs("expiry_reminder")).toHaveLength(1);

    await admin.from("notifications").delete().eq("kind", "expiry_reminder");
    await admin
      .from("assignments")
      .update({ reminded_at: null, expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", id);
    await admin.rpc("send_expiry_reminders");
    expect(await notifs("expiry_reminder")).toHaveLength(0);
  });

  it("no reminder for missions that last 5 minutes or less", async () => {
    const { guests } = await setup(2);
    await setPhase("missions");
    const m = await mission({ title: "Lampo", duration_minutes: 4 });
    await assign({ mission_id: m, user_id: guests[0].id });
    await admin.rpc("send_expiry_reminders");
    expect(await notifs("expiry_reminder")).toHaveLength(0);
  });

  it("guest cannot run send_expiry_reminders", async () => {
    const { guests } = await setup(1);
    const { error } = await guests[0].client.rpc("send_expiry_reminders");
    expect(error).not.toBeNull();
  });

  it("no reminder when already submitted", async () => {
    const { guests } = await setup(2);
    const id = await expiring(guests);
    await pendingSubmission(id, guests[0].id);
    await admin.rpc("send_expiry_reminders");
    expect(await notifs("expiry_reminder")).toHaveLength(0);
  });

  it("review notifies submitter and group", async () => {
    const { host, guests } = await setup(4);
    const [g1] = await twoGroups(guests);
    await setPhase("missions");
    const m = await mission({ kind: "group", title: "Foto di gruppo" });
    const a = await assign({ mission_id: m, group_id: g1 });
    const sid = await pendingSubmission(a, guests[0].id);
    expect(await notifs("submission_reviewed")).toHaveLength(0);
    const { error } = await host.client
      .from("submissions")
      .update({ status: "approved", reviewed_at: new Date().toISOString() })
      .eq("id", sid);
    expect(error).toBeNull();
    const rows = await notifs("submission_reviewed");
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set([guests[0].id, guests[1].id]));
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.title === "Missione approvata ✓" && r.body === "Foto di gruppo")).toBe(true);
  });

  it("rejection notifies with retry hint", async () => {
    const { guests } = await setup(2);
    await setPhase("missions");
    const m = await mission({ title: "Brindisi" });
    const a = await assign({ mission_id: m, user_id: guests[0].id });
    const sid = await pendingSubmission(a, guests[0].id);
    await admin.from("submissions").update({ status: "rejected" }).eq("id", sid);
    const rows = await notifs("submission_reviewed");
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe("Prova rifiutata");
    expect(rows[0].body).toBe("Brindisi – puoi riprovare");
  });

  it("auto approve does not notify", async () => {
    const { guests } = await setup(2);
    await setPhase("missions");
    const m = await mission({ requires_photo: false, auto_approve: true });
    const a = await assign({ mission_id: m, user_id: guests[0].id });
    const res = await createSubmissionCore(guests[0].client, guests[0].id, {
      assignmentId: a,
      photoPath: null,
    });
    expect(res).toEqual({ ok: true, status: "approved" });
    const { data } = await admin.from("submissions").select("status");
    expect(data?.[0].status).toBe("approved");
    expect(await notifs("submission_reviewed")).toHaveLength(0);
  });

  it("leaderboard reveal notifies all players", async () => {
    const { guests } = await setup(3);
    await admin.from("event_settings").update({ leaderboard_visible: true }).eq("id", 1);
    const rows = await notifs("leaderboard_revealed");
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((r) => r.user_id))).toEqual(new Set(guests.map((g) => g.id)));
    // No re-notification when other settings change.
    await admin.from("event_settings").update({ auto_approve: true }).eq("id", 1);
    expect(await notifs("leaderboard_revealed")).toHaveLength(3);
  });

  it("guest sees only own notifications", async () => {
    const { guests } = await setup(2);
    const [a, b] = guests;
    await admin.rpc("notify_users", {
      p_user_ids: [a.id],
      p_kind: "wave_released",
      p_title: "t",
      p_body: "b",
    });
    const own = await a.client.from("notifications").select("id");
    expect(own.data).toHaveLength(1);
    const other = await b.client.from("notifications").select("id");
    expect(other.data).toHaveLength(0);
    const ins = await b.client
      .from("notifications")
      .insert({ user_id: b.id, kind: "wave_released", title: "x", body: "y" });
    expect(ins.error).not.toBeNull();
    const fn = await b.client.rpc("notify_users", {
      p_user_ids: [b.id],
      p_kind: "wave_released",
      p_title: "x",
      p_body: "y",
    });
    expect(fn.error).not.toBeNull();
    // A guest can mark their own as read, but not change other columns.
    const read = await a.client
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", own.data![0].id);
    expect(read.error).toBeNull();
    const edit = await a.client.from("notifications").update({ title: "hack" }).eq("id", own.data![0].id);
    expect(edit.error).not.toBeNull();
  });

  it("dispatch removes gone subscriptions", async () => {
    const { guests } = await setup(2);
    const [a] = guests;
    await admin.rpc("notify_users", {
      p_user_ids: [a.id],
      p_kind: "wave_released",
      p_title: "Titolo",
      p_body: "Testo",
    });
    const [n] = await notifs();
    await admin.from("push_subscriptions").insert([
      { user_id: a.id, endpoint: "https://fcm.googleapis.com/fcm/send/ok", p256dh: "k1", auth: "a1" },
      { user_id: a.id, endpoint: "https://fcm.googleapis.com/fcm/send/gone", p256dh: "k2", auth: "a2" },
    ]);
    const payloads: string[] = [];
    const res = await dispatchNotification(admin, n.id, async (sub, payload) => {
      payloads.push(payload);
      return { statusCode: sub.endpoint.endsWith("/gone") ? 410 : 201 };
    });
    expect(res).toEqual({ sent: 1, removed: 1 });
    expect(JSON.parse(payloads[0])).toEqual({ title: "Titolo", body: "Testo", url: "/home" });
    const { data } = await admin.from("push_subscriptions").select("endpoint");
    expect(data).toEqual([{ endpoint: "https://fcm.googleapis.com/fcm/send/ok" }]);
  });

  it("dispatch deletes subscriptions with a refused endpoint without sending", async () => {
    const { guests } = await setup(1);
    await admin.rpc("notify_users", {
      p_user_ids: [guests[0].id],
      p_kind: "wave_released",
      p_title: "T",
      p_body: "B",
    });
    const [n] = await notifs();
    await admin.from("push_subscriptions").insert([
      { user_id: guests[0].id, endpoint: "https://evil.example/x", p256dh: "k", auth: "a" },
      { user_id: guests[0].id, endpoint: "https://fcm.googleapis.com/fcm/send/ok", p256dh: "k", auth: "a" },
    ]);
    const seen: string[] = [];
    const res = await dispatchNotification(admin, n.id, async (sub) => {
      seen.push(sub.endpoint);
      return { statusCode: 201 };
    });
    expect(res).toEqual({ sent: 1, removed: 1 });
    expect(seen).toEqual(["https://fcm.googleapis.com/fcm/send/ok"]);
    const { data } = await admin.from("push_subscriptions").select("endpoint");
    expect(data).toEqual([{ endpoint: "https://fcm.googleapis.com/fcm/send/ok" }]);
  });

  it("dispatch survives a failing send", async () => {
    const { guests } = await setup(1);
    await admin.rpc("notify_users", {
      p_user_ids: [guests[0].id],
      p_kind: "wave_released",
      p_title: "T",
      p_body: "B",
    });
    const [n] = await notifs();
    await admin.from("push_subscriptions").insert([
      { user_id: guests[0].id, endpoint: "https://fcm.googleapis.com/fcm/send/boom", p256dh: "k", auth: "a" },
      { user_id: guests[0].id, endpoint: "https://fcm.googleapis.com/fcm/send/ok", p256dh: "k", auth: "a" },
    ]);
    const res = await dispatchNotification(admin, n.id, async (sub) => {
      if (sub.endpoint.endsWith("/boom")) throw new Error("network");
      return { statusCode: 201 };
    });
    expect(res).toEqual({ sent: 1, removed: 0 });
    const { data } = await admin.from("push_subscriptions").select("id");
    expect(data).toHaveLength(2);
  });

  it("dispatch route rejects wrong secret", async () => {
    const previous = process.env.PUSH_DISPATCH_SECRET;
    process.env.PUSH_DISPATCH_SECRET = "s".repeat(40);
    try {
      await routeRejects();
    } finally {
      if (previous === undefined) delete process.env.PUSH_DISPATCH_SECRET;
      else process.env.PUSH_DISPATCH_SECRET = previous;
    }
  });
});

async function routeRejects() {
    const { POST } = await import("@/app/api/push/dispatch/route");
    const bad = await POST(
      new Request("http://localhost/api/push/dispatch", {
        method: "POST",
        headers: { Authorization: "Bearer wrong" },
        body: JSON.stringify({ notificationId: 1 }),
      }),
    );
    expect(bad.status).toBe(401);
    const none = await POST(
      new Request("http://localhost/api/push/dispatch", { method: "POST", body: "{}" }),
    );
    expect(none.status).toBe(401);
}
