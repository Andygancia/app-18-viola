import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { admin, createGuest, resetDb } from "./helpers";

async function setPhase(phase: "arrival" | "missions" | "finished") {
  const { error } = await admin
    .from("event_settings")
    .update({ phase })
    .eq("id", 1);
  if (error) throw error;
}

async function mission(kind = "individual") {
  const { data, error } = await admin
    .from("missions")
    .insert({ kind, title: "t", description: "d", points: 10, requires_photo: false })
    .select()
    .single();
  if (error) throw error;
  return data;
}

async function assignTo(missionId: number, userId: string) {
  const { data, error } = await admin
    .from("assignments")
    .insert({ mission_id: missionId, user_id: userId })
    .select()
    .single();
  if (error) throw error;
  return data;
}

describe("RLS", () => {
  beforeEach(async () => {
    await resetDb();
    await setPhase("missions");
  });

  async function guestWithSubmission(name = "alice") {
    const a = await createGuest(name);
    const m = await mission();
    const asg = await assignTo(m.id, a.id);
    const { data, error } = await a.client
      .from("submissions")
      .insert({ assignment_id: asg.id, submitted_by: a.id })
      .select()
      .single();
    if (error) throw error;
    return { a, m, asg, sub: data };
  }

  it("guest cannot approve own submission", async () => {
    const { a, sub } = await guestWithSubmission();
    const { data } = await a.client
      .from("submissions")
      .update({ status: "approved" })
      .eq("id", sub.id)
      .select();
    expect(data ?? []).toEqual([]);
    const { data: row } = await admin
      .from("submissions")
      .select("status")
      .eq("id", sub.id)
      .single();
    expect(row?.status).toBe("pending");
  });

  it("guest cannot read other guest submissions", async () => {
    const { sub } = await guestWithSubmission("alice");
    const b = await createGuest("bob");
    const { data, error } = await b.client.from("submissions").select();
    expect(error).toBeNull();
    expect((data ?? []).map((r) => r.id)).not.toContain(sub.id);
  });

  it("guest cannot make himself host", async () => {
    const a = await createGuest("alice");
    const { data } = await a.client
      .from("profiles")
      .update({ is_host: true })
      .eq("id", a.id)
      .select();
    expect(data ?? []).toEqual([]);
    const { data: row } = await admin
      .from("profiles")
      .select("is_host")
      .eq("id", a.id)
      .single();
    expect(row?.is_host).toBe(false);
  });

  it("guest cannot read profiles.username", async () => {
    const a = await createGuest("alice");
    const { data, error } = await a.client.from("profiles").select("username").eq("id", a.id);
    expect(error).not.toBeNull();
    expect(data).toBeNull();
    const ok = await a.client.from("profiles").select("id, display_name").eq("id", a.id);
    expect(ok.error).toBeNull();
    expect(ok.data).toHaveLength(1);
  });

  it("public sign-up is disabled", async () => {
    const anon = createClient(
      process.env.SUPABASE_TEST_URL!,
      process.env.SUPABASE_TEST_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data, error } = await anon.auth.signUp({
      email: "intruso@example.com",
      password: "password-lunga-123",
    });
    expect(error).not.toBeNull();
    expect(data.session).toBeNull();
  });

  it("guest cannot change own username", async () => {
    const a = await createGuest("alice");
    const { data: orig } = await admin.from("profiles").select("username").eq("id", a.id).single();
    const { error } = await a.client
      .from("profiles")
      .update({ username: "mallory" })
      .eq("id", a.id);
    expect(error).not.toBeNull();
    const { data: row } = await admin
      .from("profiles")
      .select("username")
      .eq("id", a.id)
      .single();
    expect(row?.username).toBe(orig?.username);
  });

  it("guest cannot see missions during arrival", async () => {
    const a = await createGuest("alice");
    const m = await mission();
    await assignTo(m.id, a.id);
    await setPhase("arrival");
    const { data } = await a.client.from("missions").select();
    expect(data).toEqual([]);
    await setPhase("missions");
    const { data: visible } = await a.client.from("missions").select();
    expect(visible).toHaveLength(1);
  });

  it("second active submission for same assignment fails", async () => {
    const { a, asg } = await guestWithSubmission();
    const { error } = await a.client
      .from("submissions")
      .insert({ assignment_id: asg.id, submitted_by: a.id, status: "pending" });
    expect(error?.code).toBe("23505");
  });

  it("guest cannot insert approved submission", async () => {
    const a = await createGuest("alice");
    const m = await mission();
    const asg = await assignTo(m.id, a.id);
    const { data, error } = await a.client
      .from("submissions")
      .insert({ assignment_id: asg.id, submitted_by: a.id, status: "approved" })
      .select()
      .single();
    expect(error).toBeNull();
    expect(data?.status).toBe("pending");
  });

  it("group member sees group assignment", async () => {
    const a = await createGuest("alice");
    const b = await createGuest("bob");
    const c = await createGuest("carol");
    const { data: g1, error: e1 } = await admin.from("groups").insert({ name: "G1" }).select().single();
    const { data: g2, error: e2 } = await admin.from("groups").insert({ name: "G2" }).select().single();
    expect(e1).toBeNull();
    expect(e2).toBeNull();
    const { error: em } = await admin.from("group_members").insert([
      { group_id: g1!.id, user_id: a.id },
      { group_id: g1!.id, user_id: b.id },
      { group_id: g2!.id, user_id: c.id },
    ]);
    expect(em).toBeNull();
    const m = await mission("group");
    const { error } = await admin
      .from("assignments")
      .insert({ mission_id: m.id, group_id: g1!.id });
    expect(error).toBeNull();
    for (const g of [a, b]) {
      const { data } = await g.client.from("assignments").select();
      expect(data).toHaveLength(1);
    }
    const { data: none } = await c.client.from("assignments").select();
    expect(none).toEqual([]);
    const { data: mem } = await a.client.from("group_members").select();
    expect(mem).toHaveLength(2);
  });

  it("guest cannot read login_name", async () => {
    const a = await createGuest("alice");
    await createGuest("bob");
    const { error } = await a.client.from("profiles").select("login_name");
    expect(error).not.toBeNull();
    const { error: starErr } = await a.client.from("profiles").select("*");
    expect(starErr).not.toBeNull();
    const { data, error: okErr } = await a.client.from("profiles").select("id, display_name, nickname");
    expect(okErr).toBeNull();
    expect(data!.length).toBeGreaterThan(0);
    const { data: adm } = await admin.from("profiles").select("login_name").order("login_name");
    expect(adm!.map((r) => r.login_name)).toEqual(expect.arrayContaining(["alice", "bob"]));
  });

  describe("event settings", () => {
    it("non-host cannot update settings", async () => {
      const a = await createGuest("alice");
      const { data } = await a.client
        .from("event_settings")
        .update({ max_songs_per_guest: 9 })
        .eq("id", 1)
        .select();
      expect(data ?? []).toHaveLength(0);
    });

    it("host can update settings", async () => {
      const h = await createGuest("host", { host: true });
      const { error } = await h.client
        .from("event_settings")
        .update({ max_songs_per_guest: 5 })
        .eq("id", 1);
      expect(error).toBeNull();
      const { data } = await admin
        .from("event_settings")
        .select("max_songs_per_guest")
        .eq("id", 1)
        .single();
      expect(data?.max_songs_per_guest).toBe(5);
    });
  });

  describe("song requests", () => {
    it("song limit enforced", async () => {
      await admin.from("event_settings").update({ max_songs_per_guest: 3 }).eq("id", 1);
      const a = await createGuest("alice");
      for (let i = 0; i < 3; i++) {
        const { error } = await a.client
          .from("song_requests")
          .insert({ user_id: a.id, title: `t${i}`, artist: "x" });
        expect(error).toBeNull();
      }
      const { error } = await a.client
        .from("song_requests")
        .insert({ user_id: a.id, title: "t4", artist: "x" });
      expect(error?.message).toContain("song_limit_reached");
    });

    it("guest cannot read other guests songs", async () => {
      const a = await createGuest("alice");
      const b = await createGuest("bob");
      const h = await createGuest("host", { host: true });
      await a.client.from("song_requests").insert({ user_id: a.id, title: "A", artist: "x" });
      await b.client.from("song_requests").insert({ user_id: b.id, title: "B", artist: "y" });
      const { data: forB } = await b.client.from("song_requests").select();
      expect(forB?.map((r) => r.title)).toEqual(["B"]);
      const { data: forHost } = await h.client.from("song_requests").select();
      expect(forHost).toHaveLength(2);
    });

    it("guest cannot insert played song", async () => {
      const a = await createGuest("alice");
      const { data, error } = await a.client
        .from("song_requests")
        .insert({ user_id: a.id, title: "t", artist: "x", played: true })
        .select()
        .single();
      expect(error).toBeNull();
      expect(data?.played).toBe(false);
      const { data: row } = await admin
        .from("song_requests")
        .select("played")
        .eq("id", data!.id)
        .single();
      expect(row?.played).toBe(false);
    });
  });
});
