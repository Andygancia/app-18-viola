"use server";

import { revalidatePath } from "next/cache";
import { setBackBoardedCore } from "@/lib/access/shuttle";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FAIL = "Non riuscito, riprova.";

/** Driver (access account) marks a guest as boarded on the way back. */
export async function setBackBoardedByDriver(
  guestId: string,
  boarded: boolean,
): Promise<{ error: string | null }> {
  if (typeof guestId !== "string" || !UUID_RE.test(guestId) || typeof boarded !== "boolean") {
    return { error: FAIL };
  }
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { error: FAIL };
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_host, disabled_at")
    .eq("id", auth.user.id)
    .maybeSingle();
  if (!profile || profile.role !== "access" || profile.is_host || profile.disabled_at) {
    return { error: FAIL };
  }
  try {
    const r = await setBackBoardedCore(
      createAdminClient(),
      { kind: "driver", userId: auth.user.id },
      guestId,
      boarded,
    );
    if (r.error) return { error: FAIL };
  } catch {
    return { error: FAIL };
  }
  revalidatePath("/accesso/presenti");
  return { error: null };
}
