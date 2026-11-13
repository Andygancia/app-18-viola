import type { SupabaseClient } from "@supabase/supabase-js";

/** Where to send a freshly signed-in user: hosts land on /host, guests on /home. */
export async function postLoginPath(supabase: SupabaseClient): Promise<"/host" | "/home"> {
  try {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return "/home";
    const { data } = await supabase
      .from("profiles")
      .select("is_host")
      .eq("id", auth.user.id)
      .maybeSingle();
    return data?.is_host ? "/host" : "/home";
  } catch {
    return "/home";
  }
}
