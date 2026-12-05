import type { SupabaseClient } from "@supabase/supabase-js";

export type MalusStatus = "active" | "contested" | "confirmed" | "annulled";

export type MalusError =
  | "not_missions_phase"
  | "self_report"
  | "invalid_guest"
  | "invalid_malus"
  | "note_too_long"
  | "duplicate"
  | "too_many"
  | "not_found"
  | "not_contestable"
  | "invalid_state"
  | "no_guests"
  | "invalid_points"
  | "invalid_title";

const ERRORS: MalusError[] = [
  "not_missions_phase",
  "self_report",
  "invalid_guest",
  "invalid_malus",
  "note_too_long",
  "duplicate",
  "too_many",
  "not_found",
  "not_contestable",
  "invalid_state",
  "no_guests",
  "invalid_points",
  "invalid_title",
];

export type MalusType = { id: number; title: string; points: number; position: number };

export type MyMalusRow = {
  id: number;
  title: string;
  points: number;
  note: string | null;
  status: MalusStatus;
  created_at: string;
};

export type MalusPenaltyReason = "false_report" | "rejected_contest";

export type MyMalusPenaltyRow = {
  id: number;
  title: string;
  points: number;
  reason: MalusPenaltyReason;
  created_at: string;
};

export type MalusReportRow = MyMalusRow & {
  target_id: string;
  target_name: string;
  target_nickname: string | null;
  reporter_id: string | null;
  reporter_name: string | null;
  reporter_nickname: string | null;
  contested_at: string | null;
  contest_note: string | null;
  reviewed_at: string | null;
};

/** Maps an RPC error message to a known malus code (substring match), else null. */
export function mapMalusError(message: string): MalusError | null {
  return ERRORS.find((code) => message.includes(code)) ?? null;
}

function cleanNote(note?: string): string | null {
  const n = note?.trim();
  return n ? n : null;
}

/** Maps an RPC result to `{error}`; unknown errors throw. */
function result(error: { message?: string } | null): { error: MalusError | null } {
  if (!error) return { error: null };
  const msg = error.message ?? "";
  const code = mapMalusError(msg);
  if (code) return { error: code };
  throw new Error(msg);
}

/** Catalog ordered by position, then id. */
export async function listMalusTypesCore(client: SupabaseClient): Promise<MalusType[]> {
  const { data, error } = await client
    .from("malus_types")
    .select("id, title, points, position")
    .order("position", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as MalusType[];
}

/** Inserts (no id) or updates (id) a catalog entry after validating title and points. */
export async function upsertMalusTypeCore(
  client: SupabaseClient,
  input: { id?: number; title: string; points: number; position: number },
): Promise<{ error: MalusError | null }> {
  const title = input.title.trim();
  if (title.length < 1 || title.length > 80) return { error: "invalid_title" };
  if (!Number.isInteger(input.points) || input.points < 1 || input.points > 1000) {
    return { error: "invalid_points" };
  }
  const row = { title, points: input.points, position: input.position };
  const { error } =
    input.id === undefined
      ? await client.from("malus_types").insert(row)
      : await client.from("malus_types").update(row).eq("id", input.id);
  if (error) throw new Error(error.message);
  return { error: null };
}

/** Deletes a catalog entry; existing reports keep their copied title and points. */
export async function deleteMalusTypeCore(client: SupabaseClient, id: number): Promise<void> {
  const { error } = await client.from("malus_types").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function reportMalusCore(
  client: SupabaseClient,
  targetId: string,
  malusTypeId: number,
  note?: string,
): Promise<{ error: MalusError | null }> {
  const { error } = await client.rpc("report_malus", {
    p_target: targetId,
    p_malus_type: malusTypeId,
    p_note: cleanNote(note),
  });
  return result(error);
}

export async function contestMalusCore(
  client: SupabaseClient,
  reportId: number,
  note?: string,
): Promise<{ error: MalusError | null }> {
  const { error } = await client.rpc("contest_malus", { p_report: reportId, p_note: cleanNote(note) });
  return result(error);
}

export async function myMalusCore(client: SupabaseClient): Promise<MyMalusRow[]> {
  const { data, error } = await client.rpc("my_malus");
  if (error) throw new Error(error.message);
  return (data ?? []) as MyMalusRow[];
}

export async function myMalusPenaltiesCore(client: SupabaseClient): Promise<MyMalusPenaltyRow[]> {
  const { data, error } = await client.rpc("my_malus_penalties");
  if (error) throw new Error(error.message);
  return (data ?? []) as MyMalusPenaltyRow[];
}

export async function hostAssignMalusCore(
  admin: SupabaseClient,
  userIds: string[],
  malusTypeId: number,
  note?: string,
): Promise<{ error: MalusError | null }> {
  const { error } = await admin.rpc("host_assign_malus", {
    p_user_ids: userIds,
    p_malus_type: malusTypeId,
    p_note: cleanNote(note),
  });
  return result(error);
}

export async function reviewMalusCore(
  admin: SupabaseClient,
  reportId: number,
  decision: "annul" | "confirm",
): Promise<{ error: MalusError | null }> {
  const { error } = await admin.rpc("review_malus", { p_report: reportId, p_decision: decision });
  return result(error);
}

type ProfileJoin = { display_name: string; nickname: string | null };
const one = (p: unknown): ProfileJoin | null =>
  ((Array.isArray(p) ? p[0] : p) as ProfileJoin | null | undefined) ?? null;

/** All reports (or only those against `targetId`): contested first (oldest contest first), then newest created_at. */
export async function listMalusReportsCore(
  admin: SupabaseClient,
  opts: { targetId?: string } = {},
): Promise<MalusReportRow[]> {
  let query = admin
    .from("malus_reports")
    .select(
      "id, title, points, note, status, created_at, target_id, reporter_id, contested_at, contest_note, reviewed_at, " +
        "target:profiles!malus_reports_target_id_fkey(display_name, nickname), " +
        "reporter:profiles!malus_reports_reporter_id_fkey(display_name, nickname)",
    );
  if (opts.targetId !== undefined) query = query.eq("target_id", opts.targetId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as unknown as Record<string, unknown>[]).map((r): MalusReportRow => {
    const target = one(r.target);
    const reporter = one(r.reporter);
    return {
      id: r.id as number,
      title: r.title as string,
      points: r.points as number,
      note: (r.note as string | null) ?? null,
      status: r.status as MalusStatus,
      created_at: r.created_at as string,
      target_id: r.target_id as string,
      target_name: target?.display_name ?? "",
      target_nickname: target?.nickname ?? null,
      reporter_id: (r.reporter_id as string | null) ?? null,
      reporter_name: reporter?.display_name ?? null,
      reporter_nickname: reporter?.nickname ?? null,
      contested_at: (r.contested_at as string | null) ?? null,
      contest_note: (r.contest_note as string | null) ?? null,
      reviewed_at: (r.reviewed_at as string | null) ?? null,
    };
  });
  const time = (s: string | null) => (s ? new Date(s).getTime() : 0);
  return rows.sort((a, b) => {
    const ac = a.status === "contested";
    const bc = b.status === "contested";
    if (ac !== bc) return ac ? -1 : 1;
    if (ac) return time(a.contested_at) - time(b.contested_at) || a.id - b.id;
    return time(b.created_at) - time(a.created_at) || b.id - a.id;
  });
}

/** received = points of non-annulled reports against the user; penalties = false reports + rejected contests. */
export async function malusTotalsCore(
  admin: SupabaseClient,
  userId: string,
): Promise<{ received: number; penalties: number }> {
  const [rep, pen] = await Promise.all([
    admin.from("malus_reports").select("points").eq("target_id", userId).neq("status", "annulled"),
    admin.from("malus_penalties").select("points").eq("user_id", userId),
  ]);
  if (rep.error) throw new Error(rep.error.message);
  if (pen.error) throw new Error(pen.error.message);
  const sum = (rows: { points: number }[] | null) => (rows ?? []).reduce((s, r) => s + r.points, 0);
  return { received: sum(rep.data), penalties: sum(pen.data) };
}
