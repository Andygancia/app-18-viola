import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { loginWithNameCore } from "@/lib/auth/login";
import { loginLockStates, unlockLoginCore } from "@/lib/auth/unlock";
import { admin, createGuest, resetDb } from "./helpers";

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

function signInFn() {
  const client = createClient(process.env.SUPABASE_TEST_URL!, process.env.SUPABASE_TEST_ANON_KEY!, noSession);
  return (email: string, password: string) => client.auth.signInWithPassword({ email, password });
}

async function setAttempts(name: string, failures: number, lockedUntil: string | null) {
  const { error } = await admin
    .from("login_attempts")
    .upsert({ login_name: name, failures, locked_until: lockedUntil });
  if (error) throw error;
}

beforeEach(resetDb);

describe("host unlock", () => {
  it("loginLockStates reports open once a timed lock has expired", async () => {
    await createGuest("elena");
    await setAttempts("elena", 6, new Date(Date.now() - 10 * 60_000).toISOString());
    const states = await loginLockStates(admin, ["elena"]);
    expect(states.get("elena")).toBe("open");
  });

  it("unlock clears a permanent block", async () => {
    const g = await createGuest("anna", { pin: "1234" });
    await setAttempts("anna", 20, "infinity");
    const blocked = await loginWithNameCore(admin, signInFn(), { name: "anna", pin: "1234" });
    expect(blocked).toEqual({ ok: false, error: "blocked" });

    await unlockLoginCore(admin, g.id);
    const { data } = await admin.from("login_attempts").select("login_name").eq("login_name", "anna");
    expect(data).toEqual([]);
    const ok = await loginWithNameCore(admin, signInFn(), { name: "anna", pin: "1234" });
    expect(ok).toEqual({ ok: true, userId: g.id });
  });

  it("loginLockStates reports locked and blocked", async () => {
    await createGuest("anna");
    await createGuest("bruno");
    await createGuest("carla");
    await setAttempts("anna", 6, new Date(Date.now() + 5 * 60_000).toISOString());
    await setAttempts("bruno", 20, "infinity");
    await setAttempts("carla", 2, null);
    const states = await loginLockStates(admin, ["anna", "bruno", "carla", "dario"]);
    expect(Object.fromEntries(states)).toEqual({
      anna: "locked",
      bruno: "blocked",
      carla: "open",
      dario: "open",
    });
    expect((await loginLockStates(admin, [])).size).toBe(0);
  });
});
