import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
import { pinToPassword, usernameToEmail } from "@/lib/auth/credentials";
import { loginWithNameCore } from "@/lib/auth/login";
import { finishPasskeyLoginCore, type VerifyLogin } from "@/lib/auth/passkey";
import { setUserDisabledCore } from "@/lib/guests/disable";
import { proxy } from "@/proxy";
import { admin, createGuest, resetDb } from "./helpers";

const url = process.env.SUPABASE_TEST_URL!;
const anonKey = process.env.SUPABASE_TEST_ANON_KEY!;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

function signInFn() {
  const client = createClient(url, anonKey, noSession);
  return (email: string, password: string) => client.auth.signInWithPassword({ email, password });
}

async function usernameOf(id: string): Promise<string> {
  const { data, error } = await admin.from("profiles").select("username").eq("id", id).single();
  if (error) throw error;
  return data.username as string;
}

async function disabledAt(id: string): Promise<string | null> {
  const { data, error } = await admin.from("profiles").select("disabled_at").eq("id", id).single();
  if (error) throw error;
  return data.disabled_at as string | null;
}

/** Signs in through @supabase/ssr and returns the resulting session cookies. */
async function sessionCookies(email: string, password: string): Promise<{ name: string; value: string }[]> {
  const jar = new Map<string, string>();
  const ssr = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await ssr.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return [...jar].map(([name, value]) => ({ name, value }));
}

function requestWith(path: string, cookies: { name: string; value: string }[]): NextRequest {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: { cookie: cookies.map((c) => `${c.name}=${encodeURIComponent(c.value)}`).join("; ") },
  });
}

describe("disable / re-enable accounts", () => {
  beforeEach(resetDb);

  it("disable sets disabled_at and bans", async () => {
    const g = await createGuest("Marco", { pin: "1234" });
    expect(await setUserDisabledCore(admin, g.id, true)).toEqual({ ok: true });
    expect(await disabledAt(g.id)).not.toBeNull();

    const username = await usernameOf(g.id);
    const { error } = await signInFn()(usernameToEmail(username), pinToPassword("1234", username));
    expect(error).not.toBeNull();

    const login = await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "1234" });
    expect(login).toEqual({ ok: false, error: "disabled" });
  });

  it("enable clears it and login works again with data intact", async () => {
    const g = await createGuest("Marco", { pin: "1234" });
    await admin.from("profiles").update({ nickname: "Il Capo" }).eq("id", g.id);
    await setUserDisabledCore(admin, g.id, true);
    expect(await setUserDisabledCore(admin, g.id, false)).toEqual({ ok: true });
    expect(await disabledAt(g.id)).toBeNull();

    const login = await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "1234" });
    expect(login).toEqual({ ok: true, userId: g.id });
    const { data } = await admin.from("profiles").select("nickname").eq("id", g.id).single();
    expect(data!.nickname).toBe("Il Capo");
  });

  it("host cannot be disabled", async () => {
    const h = await createGuest("Host", { host: true });
    expect(await setUserDisabledCore(admin, h.id, true)).toEqual({ ok: false, error: "cannot_disable_host" });
    expect(await disabledAt(h.id)).toBeNull();
  });

  it("unknown id is not_found", async () => {
    expect(await setUserDisabledCore(admin, "00000000-0000-4000-8000-000000000000", true)).toEqual({
      ok: false,
      error: "not_found",
    });
  });

  it("disabled login does not increase login_attempts", async () => {
    const g = await createGuest("Marco", { pin: "1234" });
    await setUserDisabledCore(admin, g.id, true);
    for (let i = 0; i < 7; i++) {
      const res = await loginWithNameCore(admin, signInFn(), { name: "Marco", pin: "1234" });
      expect(res).toEqual({ ok: false, error: "disabled" });
    }
    const { data } = await admin.from("login_attempts").select("login_name");
    expect(data).toEqual([]);
  });

  it("access users can be disabled too", async () => {
    const a = await createGuest("Autista", { role: "access" });
    expect(await setUserDisabledCore(admin, a.id, true)).toEqual({ ok: true });
    expect(await disabledAt(a.id)).not.toBeNull();
  });

  it("passkey login of a disabled user is refused", async () => {
    const g = await createGuest("Marco");
    await admin.from("passkeys").insert({ id: "cred-m", user_id: g.id, public_key: "AQID", counter: 1 });
    await setUserDisabledCore(admin, g.id, true);
    const { data: ch } = await admin
      .from("webauthn_challenges")
      .insert({ kind: "login", challenge: "chal", expires_at: new Date(Date.now() + 60_000).toISOString() })
      .select("id")
      .single();
    const verify = vi.fn().mockResolvedValue({ verified: true, authenticationInfo: { newCounter: 2 } });
    const res = await finishPasskeyLoginCore(
      admin,
      ch!.id,
      { id: "cred-m" } as unknown as AuthenticationResponseJSON,
      verify as unknown as VerifyLogin,
      { rpID: "localhost", origin: "http://localhost:3000", rpName: "Festa" },
    );
    expect(res).toEqual({ ok: false, error: "disabled" });
  });

  describe("proxy", () => {
    beforeEach(() => {
      process.env.NEXT_PUBLIC_SUPABASE_URL = url;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = anonKey;
    });

    async function openSession(pin: string, id: string) {
      const username = await usernameOf(id);
      return sessionCookies(usernameToEmail(username), pinToPassword(pin, username));
    }

    it("an already-open session is signed out and sent to /login?disabled=1", async () => {
      const g = await createGuest("Marco", { pin: "1234" });
      const cookies = await openSession("1234", g.id);
      await setUserDisabledCore(admin, g.id, true);

      const res = await proxy(requestWith("/home", cookies));
      expect(res.status).toBe(307);
      const location = new URL(res.headers.get("location")!);
      expect(location.pathname).toBe("/login");
      expect(location.search).toBe("?disabled=1");
      // Session cookies are cleared on the redirect.
      const cleared = res.cookies.getAll().filter((c) => c.name.startsWith("sb-"));
      expect(cleared.length).toBeGreaterThan(0);
      expect(cleared.every((c) => c.value === "")).toBe(true);
    });

    it("non-protected paths are redirected too", async () => {
      const g = await createGuest("Marco", { pin: "1234" });
      const cookies = await openSession("1234", g.id);
      await setUserDisabledCore(admin, g.id, true);
      const res = await proxy(requestWith("/songs", cookies));
      expect(new URL(res.headers.get("location")!).search).toBe("?disabled=1");
    });

    it("a server action request gets an action redirect to /login?disabled=1", async () => {
      const g = await createGuest("Marco", { pin: "1234" });
      const cookies = await openSession("1234", g.id);
      await setUserDisabledCore(admin, g.id, true);
      const req = requestWith("/home", cookies);
      const actionReq = new NextRequest(req.url, {
        method: "POST",
        headers: { cookie: req.headers.get("cookie")!, "next-action": "abc123" },
      });
      const res = await proxy(actionReq);
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
      expect(res.headers.get("x-action-redirect")).toBe("/login?disabled=1;replace");
      const cleared = res.cookies.getAll().filter((c) => c.name.startsWith("sb-"));
      expect(cleared.length).toBeGreaterThan(0);
      expect(cleared.every((c) => c.value === "")).toBe(true);
    });

    it("disabled_at alone (no ban) is enough to redirect", async () => {
      const g = await createGuest("Marco", { pin: "1234" });
      const cookies = await openSession("1234", g.id);
      await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", g.id);
      const res = await proxy(requestWith("/home", cookies));
      expect(res.status).toBe(307);
      const location = new URL(res.headers.get("location")!);
      expect(`${location.pathname}${location.search}`).toBe("/login?disabled=1");
      const cleared = res.cookies.getAll().filter((c) => c.name.startsWith("sb-"));
      expect(cleared.length).toBeGreaterThan(0);
      expect(cleared.every((c) => c.value === "")).toBe(true);
    });

    it("a router.refresh() RSC request from /accesso is redirected to /login?disabled=1", async () => {
      const a = await createGuest("Autista", { pin: "1234", role: "access" });
      const cookies = await openSession("1234", a.id);
      await setUserDisabledCore(admin, a.id, true);
      const base = requestWith("/accesso?_rsc=abc12", cookies);
      const rscReq = new NextRequest(base.url, {
        headers: { cookie: base.headers.get("cookie")!, rsc: "1", "next-router-state-tree": "%5B%5D" },
      });
      const res = await proxy(rscReq);
      expect(res.status).toBe(307);
      const location = new URL(res.headers.get("location")!);
      expect(`${location.pathname}${location.search}`).toBe("/login?disabled=1");
    });

    it("does not redirect on /login itself", async () => {
      const g = await createGuest("Marco", { pin: "1234" });
      const cookies = await openSession("1234", g.id);
      await setUserDisabledCore(admin, g.id, true);
      const res = await proxy(requestWith("/login?disabled=1", cookies));
      expect(res.headers.get("location")).toBeNull();
    });

    it("an enabled user passes through", async () => {
      const g = await createGuest("Marco", { pin: "1234" });
      const cookies = await openSession("1234", g.id);
      const res = await proxy(requestWith("/home", cookies));
      expect(res.headers.get("location")).toBeNull();
    });
  });
});
