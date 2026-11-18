import { readFileSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { pinToPassword, usernameToEmail } from "../../src/lib/auth/credentials";
import { createGuestCore } from "../../src/lib/guests/manage";
import { startMissionsPhase } from "../../src/lib/missions/phase";

const url = process.env.SUPABASE_TEST_URL!;
const anonKey = process.env.SUPABASE_TEST_ANON_KEY!;
const serviceKey = process.env.SUPABASE_TEST_SERVICE_KEY!;
const dbUrl =
  process.env.SUPABASE_TEST_DB_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

export const admin: SupabaseClient = createClient(url, serviceKey, noSession);

/**
 * Creates a guest through createGuestCore and signs a client in as them.
 * Tests assume present guests, so they are checked in unless `checkedIn: false`.
 * Access users (`role: "access"`) are never checked in unless `checkedIn: true`
 * (set directly via admin, bypassing setCheckedInCore).
 */
export async function createGuest(
  name: string,
  opts: { host?: boolean; pin?: string; checkedIn?: boolean; role?: "guest" | "access" } = {},
): Promise<{ id: string; client: SupabaseClient; pin: string }> {
  const res = await createGuestCore(admin, {
    name,
    pin: opts.pin,
    isHost: opts.host ?? false,
    role: opts.role,
  });
  if (!res.ok) throw new Error(`createGuest failed: ${res.error}`);
  const checkIn = opts.role === "access" ? opts.checkedIn === true : opts.checkedIn !== false;
  if (checkIn && !opts.host) {
    const { error } = await admin
      .from("profiles")
      .update({ checked_in_at: new Date().toISOString() })
      .eq("id", res.id);
    if (error) throw error;
  }
  const { data: profile, error: pErr } = await admin
    .from("profiles")
    .select("username")
    .eq("id", res.id)
    .single();
  if (pErr) throw pErr;
  const client = createClient(url, anonKey, noSession);
  const { error: sErr } = await client.auth.signInWithPassword({
    email: usernameToEmail(profile.username),
    password: pinToPassword(res.pin, profile.username),
  });
  if (sErr) throw sErr;
  return { id: res.id, client, pin: res.pin };
}

export async function resetDb(): Promise<void> {
  const pg = new Client({ connectionString: dbUrl });
  await pg.connect();
  try {
    await pg.query(`
      truncate table public.submissions, public.assignments, public.group_members,
        public.groups, public.missions, public.song_requests, public.info_sections,
        public.event_settings, public.profiles, public.waves,
        public.passkeys, public.webauthn_challenges,
        public.guest_pins, public.login_attempts,
        public.notifications, public.push_subscriptions,
        public.saved_evenings, public.saved_evening_guests, public.saved_evening_photos,
        public.mission_audience,
        public.bonus_points, public.mission_plan, public.duels,
        public.malus_types, public.malus_reports, public.malus_penalties restart identity cascade`);
    await pg.query("delete from auth.users");
    await pg.query(readFileSync(path.resolve("supabase/seed.sql"), "utf8"));
  } finally {
    await pg.end();
  }
}

/** Runs raw SQL as postgres on the local test database (e.g. a temporary trigger). */
export async function sql(query: string): Promise<void> {
  const pg = new Client({ connectionString: dbUrl });
  await pg.connect();
  try {
    await pg.query(query);
  } finally {
    await pg.end();
  }
}

/** Makes every planned/waiting plan row due now and runs the release engine once. */
export async function releaseWholePlan(): Promise<number> {
  const { error } = await admin
    .from("mission_plan")
    .update({ planned_at: new Date(Date.now() - 60_000).toISOString() })
    .in("status", ["planned", "waiting"]);
  if (error) throw error;
  const { data, error: rErr } = await admin.rpc("release_due_plan");
  if (rErr) throw rErr;
  return data as number;
}

/**
 * Starts the missions phase (plan generated if missing) and releases the whole plan at once,
 * like the old immediate start. For tests that need assignments right away.
 */
export async function startMissionsNow(): Promise<{ players: number; groups: number; assignments: number }> {
  const summary = await startMissionsPhase(admin);
  return { ...summary, assignments: summary.assignments + (await releaseWholePlan()) };
}
