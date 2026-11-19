import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { loginWithNameCore } from "@/lib/auth/login";
import { createGuestCore } from "@/lib/guests/manage";
import { admin, resetDb } from "./helpers";

// scripts/create-host.mjs duplicates the account logic of src/lib/guests/manage.ts by hand
// (plain Node, no TypeScript). If the two drift apart, the script still prints "Host creato"
// but the host gets "Nome o PIN errati" at login. This runs the real script and logs in with
// the app's own code, so any drift in name normalization, email or password derivation fails here.

const run = promisify(execFile);
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

function signInFn() {
  const client = createClient(
    process.env.SUPABASE_TEST_URL!,
    process.env.SUPABASE_TEST_ANON_KEY!,
    noSession,
  );
  return (email: string, password: string) =>
    client.auth.signInWithPassword({ email, password });
}

function createHost(name: string, pin: string) {
  return run("node", ["scripts/create-host.mjs", name, pin], {
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: process.env.SUPABASE_TEST_URL!,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_TEST_SERVICE_KEY!,
      PIN_PEPPER: process.env.PIN_PEPPER!,
    },
  });
}

describe("scripts/create-host.mjs", () => {
  beforeEach(resetDb);

  it("creates a host the app can log in", async () => {
    const { stdout } = await createHost("  Nicolò   Bianchi ", "4321");
    expect(stdout).toContain("Host creato: Nicolò Bianchi (PIN 4321)");

    const { data: profile, error } = await admin
      .from("profiles")
      .select("id, display_name, is_host, role, checked_in_at")
      .eq("login_name", "nicolo bianchi")
      .single();
    if (error) throw error;
    expect(profile).toMatchObject({ display_name: "Nicolò Bianchi", is_host: true, role: "guest" });
    expect(profile.checked_in_at).not.toBeNull();

    // Typed differently on purpose: the app must normalize it to the same login name.
    const login = await loginWithNameCore(admin, signInFn(), { name: "NICOLO bianchi", pin: "4321" });
    expect(login).toEqual({ ok: true, userId: profile.id });
  });

  it("reserves the PIN for the app", async () => {
    await createHost("Nicolò Bianchi", "4321");
    expect(await createGuestCore(admin, { name: "Altro Invitato", pin: "4321" })).toEqual({
      ok: false,
      error: "pin_taken",
    });
  });
});
