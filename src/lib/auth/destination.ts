import type { SupabaseClient } from "@supabase/supabase-js";

export type PostLoginPath = "/host" | "/home" | "/accesso";

/** Where to send a freshly signed-in user: hosts land on /host, access users on /accesso, guests on /home. */
export async function postLoginPath(supabase: SupabaseClient): Promise<PostLoginPath> {
  try {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return "/home";
    const { data } = await supabase
      .from("profiles")
      .select("is_host, role")
      .eq("id", auth.user.id)
      .maybeSingle();
    if (data?.is_host) return "/host";
    return data?.role === "access" ? "/accesso" : "/home";
  } catch {
    return "/home";
  }
}
