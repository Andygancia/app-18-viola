import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Loads the signed-in user's access token into the Realtime client. Await it before
 * `.subscribe()`: realtime-js freezes the join message when subscribe() runs, so a channel
 * subscribed while the auth session is still loading joins as `anon` (RLS then filters every
 * event) and the token that arrives a moment later never reaches that join.
 * Never throws: on failure the channel is still subscribed.
 */
export async function ensureRealtimeAuth(supabase: Pick<SupabaseClient, "realtime">): Promise<void> {
  try {
    await supabase.realtime.setAuth();
  } catch (err) {
    console.warn("realtime auth failed, subscribing anyway", err);
  }
}
