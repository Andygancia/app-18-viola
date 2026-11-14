import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Pending proofs counter shown next to the review link in the host nav. */
export async function PendingCount() {
  await connection();
  const supabase = await createClient();
  const { count } = await supabase
    .from("submissions")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending")
    // Same filter as Revisione: proofs of deleted guests without an assignment are not reviewable.
    .not("assignment_id", "is", null);
  if (!count) return null;
  return (
    <span
      aria-label={`${count} da revisionare`}
      className="ml-1.5 inline-block min-w-5 rounded-full bg-red-700 px-1.5 text-center text-xs text-white"
    >
      {count}
    </span>
  );
}
