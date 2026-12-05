"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isAllowedPushEndpoint } from "./endpoints";

const MAX_SUBSCRIPTIONS = 5;

type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };

async function currentUserId(): Promise<string> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Not signed in");
  return data.user.id;
}

export async function savePushSubscription(sub: Sub): Promise<void> {
  const userId = await currentUserId();
  if (
    typeof sub?.endpoint !== "string" ||
    !isAllowedPushEndpoint(sub.endpoint) ||
    sub.endpoint.length > 2048 ||
    typeof sub.keys?.p256dh !== "string" ||
    typeof sub.keys?.auth !== "string" ||
    sub.keys.p256dh.length === 0 ||
    sub.keys.auth.length === 0 ||
    sub.keys.p256dh.length > 256 ||
    sub.keys.auth.length > 256
  ) {
    throw new Error("Invalid subscription");
  }
  // Service role: the same browser endpoint may move between guests on a shared device.
  const admin = createAdminClient();
  const { error } = await admin
    .from("push_subscriptions")
    .upsert(
      { user_id: userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
      { onConflict: "endpoint" },
    );
  if (error) throw new Error(error.message);

  // Keep at most 5 subscriptions per guest: drop the oldest beyond that.
  const { data: rows } = await admin
    .from("push_subscriptions")
    .select("id")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  const stale = (rows ?? []).slice(MAX_SUBSCRIPTIONS).map((r) => r.id as number);
  if (stale.length > 0) await admin.from("push_subscriptions").delete().in("id", stale);
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  await currentUserId();
  const supabase = await createClient();
  // RLS limits this to the caller's own rows.
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) throw new Error(error.message);
}

export async function markNotificationsRead(): Promise<void> {
  await currentUserId();
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);
  if (error) throw new Error(error.message);
}
