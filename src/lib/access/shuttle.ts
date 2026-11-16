import type { SupabaseClient } from "@supabase/supabase-js";
import { guestLabel } from "@/lib/profile/label";

export type ShuttleTrip = "none" | "out" | "back";
export type ShuttleMode = "auto" | "none" | "out" | "back";

/** The trip the driver actually sees: auto flips to "back" from the return time on. */
export function effectiveTrip(mode: ShuttleMode, returnAt: string | null, now: Date): ShuttleTrip {
  if (mode !== "auto") return mode;
  return returnAt !== null && now.getTime() >= new Date(returnAt).getTime() ? "back" : "out";
}

export type ShuttleRow = {
  id: string;
  display_name: string;
  nickname: string | null;
  checked_in_at: string | null;
  shuttle_out: boolean;
  shuttle_back: boolean;
  back_boarded_at: string | null;
};

type Entry = { id: string; label: string };

/** Splits the riders of the current trip into done / pending, each sorted in Italian order. */
export function splitShuttle(
  trip: ShuttleTrip,
  rows: ShuttleRow[],
): { done: Entry[]; pending: Entry[] } | null {
  if (trip === "none") return null;
  const done: Entry[] = [];
  const pending: Entry[] = [];
  for (const r of rows) {
    const rides = trip === "out" ? r.shuttle_out : r.shuttle_back;
    if (!rides) continue;
    const isDone = trip === "out" ? r.checked_in_at !== null : r.back_boarded_at !== null;
    (isDone ? done : pending).push({ id: r.id, label: guestLabel(r.display_name, r.nickname) });
  }
  const byLabel = (a: Entry, b: Entry) => a.label.localeCompare(b.label, "it");
  return { done: done.sort(byLabel), pending: pending.sort(byLabel) };
}

export async function setShuttleModeCore(admin: SupabaseClient, mode: ShuttleMode): Promise<void> {
  const { error } = await admin.from("event_settings").update({ shuttle_trip: mode }).eq("id", 1);
  if (error) throw new Error(error.message);
}

export async function setShuttleReturnAtCore(
  admin: SupabaseClient,
  returnAt: string | null,
): Promise<void> {
  const { error } = await admin
    .from("event_settings")
    .update({ shuttle_return_at: returnAt })
    .eq("id", 1);
  if (error) throw new Error(error.message);
}

/** Ticks the out or back flag for every eligible guest (role guest, not host, not disabled). */
export async function setAllShuttleCore(
  admin: SupabaseClient,
  field: "out" | "back",
  value: true,
): Promise<void> {
  const { error } = await admin
    .from("profiles")
    .update({ [field === "out" ? "shuttle_out" : "shuttle_back"]: value })
    .eq("role", "guest")
    .eq("is_host", false)
    .is("disabled_at", null);
  if (error) throw new Error(error.message);
}

/** Sets the guest's out/back flags. Only eligible guests (role guest, not host, not disabled). */
export async function setGuestShuttleCore(
  admin: SupabaseClient,
  userId: string,
  patch: { out?: boolean; back?: boolean },
): Promise<{ error: "not_found" | null }> {
  const update: Record<string, unknown> = {};
  if (patch.out !== undefined) update.shuttle_out = patch.out;
  if (patch.back !== undefined) {
    update.shuttle_back = patch.back;
    if (!patch.back) update.back_boarded_at = null;
  }
  if (Object.keys(update).length === 0) return { error: null };
  const { data, error } = await admin
    .from("profiles")
    .update(update)
    .eq("id", userId)
    .eq("role", "guest")
    .eq("is_host", false)
    .is("disabled_at", null)
    .select("id");
  if (error) throw new Error(error.message);
  return { error: data && data.length > 0 ? null : "not_found" };
}

/** Marks a guest boarded (or not) on the way back. Enforces the driver / host rules. */
export async function setBackBoardedCore(
  admin: SupabaseClient,
  actor: { kind: "host" } | { kind: "driver"; userId: string },
  guestId: string,
  boarded: boolean,
  now: Date = new Date(),
): Promise<{ error: "not_allowed" | null }> {
  if (actor.kind === "driver") {
    const { data: me, error: meErr } = await admin
      .from("profiles")
      .select("id")
      .eq("id", actor.userId)
      .eq("role", "access")
      .eq("is_host", false)
      .is("disabled_at", null)
      .maybeSingle();
    if (meErr) throw new Error(meErr.message);
    if (!me) return { error: "not_allowed" };
    const { data: s, error: sErr } = await admin
      .from("event_settings")
      .select("shuttle_trip, shuttle_return_at")
      .eq("id", 1)
      .single();
    if (sErr) throw new Error(sErr.message);
    if (effectiveTrip(s.shuttle_trip as ShuttleMode, s.shuttle_return_at as string | null, now) !== "back") return { error: "not_allowed" };
  }
  const { data, error } = await admin
    .from("profiles")
    .update({ back_boarded_at: boarded ? new Date().toISOString() : null })
    .eq("id", guestId)
    .eq("role", "guest")
    .eq("is_host", false)
    .is("disabled_at", null)
    .eq("shuttle_back", true)
    .select("id");
  if (error) throw new Error(error.message);
  return { error: data && data.length > 0 ? null : "not_allowed" };
}

/** Mode, return time, effective trip plus the eligible guests. Works with an access user's own client (column grants). */
export async function loadShuttleCore(
  client: SupabaseClient,
  now: Date = new Date(),
): Promise<{ mode: ShuttleMode; returnAt: string | null; trip: ShuttleTrip; rows: ShuttleRow[] }> {
  const { data: s, error: sErr } = await client
    .from("event_settings")
    .select("shuttle_trip, shuttle_return_at")
    .eq("id", 1)
    .single();
  if (sErr) throw new Error(sErr.message);
  const { data, error } = await client
    .from("profiles")
    .select("id, display_name, nickname, checked_in_at, shuttle_out, shuttle_back, back_boarded_at")
    .eq("role", "guest")
    .eq("is_host", false)
    .is("disabled_at", null);
  if (error) throw new Error(error.message);
  const mode = s.shuttle_trip as ShuttleMode;
  const returnAt = (s.shuttle_return_at as string | null) ?? null;
  return {
    mode,
    returnAt,
    trip: effectiveTrip(mode, returnAt, now),
    rows: (data ?? []) as ShuttleRow[],
  };
}
