import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Contested malus counter shown next to the Malus link in the host nav. */
export async function MalusContestedCount() {
  await connection();
  // The nav sits outside HostGuard: only a host session may trigger the admin read.
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data: profile } = await supabase.from("profiles").select("is_host").eq("id", auth.user.id).maybeSingle();
  if (!profile?.is_host) return null;
  const { count } = await createAdminClient()
    .from("malus_reports")
    .select("id", { count: "exact", head: true })
    .eq("status", "contested");
  if (!count) return null;
  return (
    <span
      aria-label={`${count} contestate`}
      className="ml-1.5 inline-block min-w-5 rounded-full bg-red-700 px-1.5 text-center text-xs text-white"
    >
      {count}
    </span>
  );
}
