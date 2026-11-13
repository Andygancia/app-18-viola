import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

type HostContext = { supabase: SupabaseClient; userId: string };

/** Returns the context for a logged-in host, or why it is not available. */
async function resolveHost(): Promise<
  { ok: true; ctx: HostContext } | { ok: false; reason: "no_session" | "not_host" }
> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false, reason: "no_session" };
  const { data: profile } = await supabase
    .from("profiles")
    .select("is_host")
    .eq("id", data.user.id)
    .maybeSingle();
  if (!profile?.is_host) return { ok: false, reason: "not_host" };
  return { ok: true, ctx: { supabase, userId: data.user.id } };
}

/** For layouts and pages: redirects non-hosts to /home (no session: /login). */
export async function requireHost(): Promise<HostContext> {
  await connection();
  const res = await resolveHost();
  if (!res.ok) redirect(res.reason === "no_session" ? "/login" : "/home");
  return res.ctx;
}

/** For server actions: throws instead of redirecting. */
export async function requireHostForAction(): Promise<HostContext> {
  const res = await resolveHost();
  if (!res.ok) throw new Error("forbidden");
  return res.ctx;
}
