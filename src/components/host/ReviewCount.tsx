import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Pending proofs + contested malus counter shown next to the Revisione link in the host nav. */
export async function ReviewCount() {
  await connection();
  // The nav sits outside HostGuard: only a host session may trigger the admin read.
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data: profile } = await supabase.from("profiles").select("is_host").eq("id", auth.user.id).maybeSingle();
  if (!profile?.is_host) return null;
  const [proofs, malus] = await Promise.all([
    supabase
      .from("submissions")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      // Same filter as Revisione: proofs of deleted guests without an assignment are not reviewable.
      .not("assignment_id", "is", null),
    createAdminClient().from("malus_reports").select("id", { count: "exact", head: true }).eq("status", "contested"),
  ]);
  const count = (proofs.count ?? 0) + (malus.count ?? 0);
  if (!count) return null;
  return (
    <span
      aria-label={`${count} da revisionare`}
      className="ml-1.5 inline-block min-w-5 rounded-full bg-vv-fuchsia px-1.5 text-center text-xs text-vv-text"
    >
      {count}
    </span>
  );
}
