"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { completeTutorialCore } from "@/lib/tutorial/complete";
import { TUTORIAL_OPEN_COOKIE, TUTORIAL_OPEN_MAX_AGE } from "@/lib/tutorial/latch";
import { createClient } from "@/lib/supabase/server";

/**
 * Marks the tutorial done. Does not revalidate, and sets the latch cookie so the guest layout
 * keeps showing the tutorial until "Inizia" (see latch.ts).
 */
export async function completeTutorial(): Promise<{ ok: boolean }> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { ok: false };
  const res = await completeTutorialCore(supabase, data.user.id);
  if (res.ok) {
    (await cookies()).set(TUTORIAL_OPEN_COOKIE, "1", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: TUTORIAL_OPEN_MAX_AGE,
      path: "/",
    });
  }
  return res;
}

/** Leaving the tutorial: drops the latch cookie and refreshes cached data. No DB write. */
export async function finishTutorial(): Promise<void> {
  (await cookies()).delete(TUTORIAL_OPEN_COOKIE);
  revalidatePath("/", "layout");
}
