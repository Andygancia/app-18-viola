import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { loginWithNameCore } from "@/lib/auth/login";
import { admin, createGuest, resetDb } from "./helpers";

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

type Attempt = { failures: number; locked_until: string | null };

async function attempt(name: string): Promise<Attempt> {
  const { data, error } = await admin.rpc("register_login_attempt", { p_login_name: name });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) as Attempt;
}

/** Six failures from a clean (or just-expired) counter: the 6th takes the lock. */
async function lockOnce(name: string): Promise<Attempt> {
  let last!: Attempt;
  for (let i = 0; i < 6; i++) last = await attempt(name);
  return last;
}

async function expire(name: string): Promise<void> {
  const { error } = await admin
    .from("login_attempts")
    .update({ locked_until: new Date(Date.now() - 1000).toISOString() })
    .eq("login_name", name);
  if (error) throw error;
}

function expectMinutesFromNow(lockedUntil: string | null, minutes: number) {
  expect(lockedUntil).not.toBeNull();
  const delta = new Date(lockedUntil!).getTime() - (Date.now() + minutes * 60_000);
  expect(Math.abs(delta)).toBeLessThan(30_000);
}

beforeEach(resetDb);

describe("escalating lockout", () => {
  it("first lock is 5 minutes", async () => {
    await createGuest("Marco");
    const r = await lockOnce("marco");
    expect(r.failures).toBe(6);
    expectMinutesFromNow(r.locked_until, 5);
  });

  it("second lock is 1 hour", async () => {
    await createGuest("Marco");
    await lockOnce("marco");
    await expire("marco");
    const r = await lockOnce("marco");
    expectMinutesFromNow(r.locked_until, 60);
    const { data } = await admin.from("login_attempts").select("lock_level").eq("login_name", "marco");
    expect(data![0].lock_level).toBe(1);
  });

  it("third lock is permanent", async () => {
    await createGuest("Marco");
    await lockOnce("marco");
    await expire("marco");
    await lockOnce("marco");
    await expire("marco");
    const r = await lockOnce("marco");
    expect(r.locked_until).toBe("infinity");
    expect((await attempt("marco")).locked_until).toBe("infinity");
  });

  it("host lock is always 5 minutes", async () => {
    await createGuest("Capo", { host: true });
    for (let i = 0; i < 3; i++) {
      const r = await lockOnce("capo");
      expectMinutesFromNow(r.locked_until, 5);
      await expire("capo");
    }
  });

  it("unknown name escalates like a guest", async () => {
    await lockOnce("nessuno");
    await expire("nessuno");
    await lockOnce("nessuno");
    await expire("nessuno");
    expect((await lockOnce("nessuno")).locked_until).toBe("infinity");
  });
});

describe("login with the new lockout", () => {
  it("host with 4-digit pin still logs in", async () => {
    const host = await createGuest("Capo", { host: true, pin: "4321" });
    const r = await loginWithNameCore(admin, signInFn(), { name: "Capo", pin: "4321" });
    expect(r).toEqual({ ok: true, userId: host.id });
  });

  it("permanent block reports blocked even with the right pin", async () => {
    await createGuest("Marco", { pin: "1234" });
    await admin
      .from("login_attempts")
      .upsert({ login_name: "marco", failures: 6, locked_until: "infinity", lock_level: 2 });
    const r = await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "1234" });
    expect(r).toEqual({ ok: false, error: "blocked" });
  });
});
