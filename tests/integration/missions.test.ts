import { beforeEach, describe, expect, it } from "vitest";
import { usernameToEmail } from "@/lib/auth/credentials";
import { registerGuestCore } from "@/lib/auth/register";
import { startMissionsPhase } from "@/lib/missions/phase";
import { admin, createGuest, resetDb } from "./helpers";

async function count(table: string): Promise<number> {
  const { count, error } = await admin
    .from(table)
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return count ?? 0;
}

async function setup() {
  await createGuest("host", { host: true });
  const guests = [];
  for (let i = 0; i < 9; i++) guests.push(await createGuest(`guest${i}`));
  return guests;
}

describe("missions phase", () => {
  beforeEach(resetDb);

  it("start phase assigns everyone", async () => {
    const guests = await setup();
    const a = guests[0];
    const { data: spec } = await admin
      .from("missions")
      .insert({ kind: "specific", title: "Speciale", points: 20, target_user_id: a.id })
      .select("id")
      .single();

    const summary = await startMissionsPhase(admin);
    expect(summary.players).toBe(9);
    expect(summary.groups).toBe(2);

    const { data: settings } = await admin.from("event_settings").select("phase").single();
    expect(settings?.phase).toBe("missions");

    for (const g of guests) {
      const { data } = await admin
        .from("assignments")
        .select("id, missions!inner(kind)")
        .eq("user_id", g.id)
        .eq("missions.kind", "individual");
      expect(data).toHaveLength(3);
    }
    const { data: aSpec } = await admin
      .from("assignments")
      .select("id")
      .eq("user_id", a.id)
      .eq("mission_id", spec!.id);
    expect(aSpec).toHaveLength(1);

    const { data: groups } = await admin.from("groups").select("id");
    expect(groups).toHaveLength(2);
    const { data: members } = await admin.from("group_members").select("user_id, group_id");
    expect(members).toHaveLength(9);
    expect(new Set(members!.map((m) => m.user_id)).size).toBe(9);
    const { data: host } = await admin.from("profiles").select("id").eq("username", "host").single();
    expect(members!.some((m) => m.user_id === host!.id)).toBe(false);
    for (const gr of groups!) {
      const { data } = await admin.from("assignments").select("id").eq("group_id", gr.id);
      expect(data).toHaveLength(2);
    }
  });

  it("start phase is idempotent", async () => {
    await setup();
    await startMissionsPhase(admin);
    const before = [await count("assignments"), await count("groups"), await count("group_members")];
    const again = await startMissionsPhase(admin);
    expect(again.assignments).toBe(0);
    expect([await count("assignments"), await count("groups"), await count("group_members")]).toEqual(
      before,
    );
  });

  it("late joiner gets missions and smallest group", async () => {
    await setup();
    await startMissionsPhase(admin);
    const { data: members } = await admin.from("group_members").select("group_id");
    const sizes = new Map<number, number>();
    for (const m of members!) sizes.set(m.group_id, (sizes.get(m.group_id) ?? 0) + 1);
    const [smallest] = [...sizes.entries()].sort((x, y) => x[1] - y[1]);
    expect(smallest[1]).toBeLessThan(Math.max(...sizes.values()));

    const res = await registerGuestCore(admin, {
      code: "FESTA2026",
      displayName: "Tardivo",
      username: "tardivo",
      pin: "123456",
    });
    if (!res.ok) throw new Error("registration failed");

    const { data: indiv } = await admin
      .from("assignments")
      .select("id, missions!inner(kind)")
      .eq("user_id", res.userId)
      .eq("missions.kind", "individual");
    expect(indiv).toHaveLength(3);
    const { data: gm } = await admin
      .from("group_members")
      .select("group_id")
      .eq("user_id", res.userId)
      .single();
    expect(gm?.group_id).toBe(smallest[0]);

    // The guest sees the group's assignments through RLS.
    const { createClient } = await import("@supabase/supabase-js");
    const client = createClient(
      process.env.SUPABASE_TEST_URL!,
      process.env.SUPABASE_TEST_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    await client.auth.signInWithPassword({ email: usernameToEmail("tardivo"), password: "123456" });
    const { data: visible } = await client.from("assignments").select("id, group_id");
    expect(visible!.filter((r) => r.group_id === smallest[0])).toHaveLength(2);
  });
});
