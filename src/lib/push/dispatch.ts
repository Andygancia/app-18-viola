import type { SupabaseClient } from "@supabase/supabase-js";

import { isAllowedPushEndpoint } from "./endpoints";

export type PushSubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

export type PushSender = (
  sub: PushSubscriptionInput,
  payload: string,
) => Promise<{ statusCode: number }>;

const GONE = [404, 410];

function statusOf(err: unknown): number | undefined {
  const code = (err as { statusCode?: unknown } | null)?.statusCode;
  return typeof code === "number" ? code : undefined;
}

/**
 * Sends one notification to every subscription of its recipient. Subscriptions that
 * answer 404/410 are deleted; any other failure is logged and never blocks the rest.
 */
export async function dispatchNotification(
  admin: SupabaseClient,
  notificationId: number,
  send: PushSender,
): Promise<{ sent: number; removed: number }> {
  const { data: n, error } = await admin
    .from("notifications")
    .select("user_id, title, body, url")
    .eq("id", notificationId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!n) return { sent: 0, removed: 0 };

  const { data: subs, error: sErr } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", n.user_id);
  if (sErr) throw new Error(sErr.message);

  const payload = JSON.stringify({ title: n.title, body: n.body, url: n.url });
  let sent = 0;
  let removed = 0;
  for (const s of subs ?? []) {
    if (!isAllowedPushEndpoint(s.endpoint as string)) {
      const { error: dErr } = await admin.from("push_subscriptions").delete().eq("id", s.id);
      if (dErr) console.error("push subscription cleanup failed", dErr.message);
      else removed += 1;
      continue;
    }
    let status: number | undefined;
    try {
      const res = await send(
        { endpoint: s.endpoint as string, keys: { p256dh: s.p256dh as string, auth: s.auth as string } },
        payload,
      );
      status = res.statusCode;
    } catch (err) {
      status = statusOf(err);
      if (status === undefined || !GONE.includes(status)) {
        console.error("push send failed", status ?? "", err instanceof Error ? err.message : err);
        continue;
      }
    }
    if (GONE.includes(status)) {
      const { error: dErr } = await admin.from("push_subscriptions").delete().eq("id", s.id);
      if (dErr) console.error("push subscription cleanup failed", dErr.message);
      else removed += 1;
    } else if (status >= 200 && status < 300) {
      sent += 1;
    } else {
      console.error("push send rejected", status);
    }
  }
  return { sent, removed };
}
