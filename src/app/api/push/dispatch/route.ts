import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sendNotification, setVapidDetails } from "web-push";
import { dispatchNotification } from "@/lib/push/dispatch";

// No `runtime` export: Next 16 with cacheComponents rejects it, and Node.js is the default.

function authorized(request: Request, secret: string | undefined): boolean {
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

// Called by the database (pg_net) with a bearer secret, never by browsers.
export async function POST(request: Request) {
  if (!authorized(request, process.env.PUSH_DISPATCH_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    console.error("push dispatch: missing VAPID environment variables");
    return NextResponse.json({ error: "not_configured" }, { status: 500 });
  }

  let notificationId: unknown;
  try {
    notificationId = ((await request.json()) as { notificationId?: unknown }).notificationId;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  if (typeof notificationId !== "number" || !Number.isInteger(notificationId)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  // Dynamic: the admin client module is "server-only", which tests cannot import.
  const { createAdminClient } = await import("@/lib/supabase/admin");
  setVapidDetails(subject, publicKey, privateKey);
  const result = await dispatchNotification(createAdminClient(), notificationId, (sub, payload) =>
    sendNotification(sub, payload, { TTL: 3600, timeout: 5000 }),
  );
  return NextResponse.json(result);
}
