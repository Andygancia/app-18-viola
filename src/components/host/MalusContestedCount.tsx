import { connection } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Contested malus counter shown next to the Malus link in the host nav. */
export async function MalusContestedCount() {
  await connection();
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
