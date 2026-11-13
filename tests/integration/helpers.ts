import { readFileSync } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { usernameToEmail } from "../../src/lib/auth/credentials";

const url = process.env.SUPABASE_TEST_URL!;
const anonKey = process.env.SUPABASE_TEST_ANON_KEY!;
const serviceKey = process.env.SUPABASE_TEST_SERVICE_KEY!;
const dbUrl =
  process.env.SUPABASE_TEST_DB_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

export const admin: SupabaseClient = createClient(url, serviceKey, noSession);

export async function createGuest(
  username: string,
  opts: { host?: boolean } = {},
): Promise<{ id: string; client: SupabaseClient }> {
  const email = usernameToEmail(username);
  const pin = "123456";
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: pin,
    email_confirm: true,
  });
  if (error) throw error;
  const id = data.user.id;
  const { error: pErr } = await admin.from("profiles").insert({
    id,
    username,
    display_name: username,
    is_host: opts.host ?? false,
  });
  if (pErr) throw pErr;
  const client = createClient(url, anonKey, noSession);
  const { error: sErr } = await client.auth.signInWithPassword({
    email,
    password: pin,
  });
  if (sErr) throw sErr;
  return { id, client };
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
        public.notifications, public.push_subscriptions restart identity cascade`);
    await pg.query("delete from auth.users");
    await pg.query(readFileSync(path.resolve("supabase/seed.sql"), "utf8"));
  } finally {
    await pg.end();
  }
}
