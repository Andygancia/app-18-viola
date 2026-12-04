import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Non-dismissible warning on every host page while the host still has the old 4-digit PIN. */
export async function HostCodeBanner({
  supabase,
  userId,
}: {
  supabase: SupabaseClient;
  userId: string;
}) {
  const { data } = await supabase
    .from("profiles")
    .select("host_code_set_at")
    .eq("id", userId)
    .maybeSingle();
  if (!data || data.host_code_set_at) return null;
  return (
    <p role="status" className="hv-note-warn">
      Il tuo codice è ancora di 4 cifre: cambialo in{" "}
      <Link href="/host/settings" className="hv-link font-medium">
        Impostazioni
      </Link>
      .
    </p>
  );
}
