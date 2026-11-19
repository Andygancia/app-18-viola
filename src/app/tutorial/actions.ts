"use server";

import { revalidatePath } from "next/cache";
import { completeTutorialCore } from "@/lib/tutorial/complete";
import { createClient } from "@/lib/supabase/server";

/**
 * Marks the tutorial done. Does not revalidate and changes no cookie: the flow must stay on
 * screen (the guest flow sets the latch cookie itself first, see latch.ts).
 */
export async function completeTutorial(): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false };
  return completeTutorialCore(supabase, data.user.id);
}

/** Refreshes cached data right before leaving the tutorial. No DB write. */
export async function finishTutorial(): Promise<void> {
  revalidatePath("/", "layout");
}
