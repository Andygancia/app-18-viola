import type { SupabaseClient } from "@supabase/supabase-js";
import { guestLabel } from "@/lib/profile/label";

export type BalanceCredit = { userId: string; label: string; points: number };

async function runBalance(admin: SupabaseClient, apply: boolean): Promise<BalanceCredit[]> {
  const { data, error } = await admin.rpc("balance_points", { p_apply: apply });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as { user_id: string; points: number }[];
  if (rows.length === 0) return [];
  const { data: profiles, error: pErr } = await admin
    .from("profiles")
    .select("id, display_name, nickname")
    .in(
      "id",
      rows.map((r) => r.user_id),
    );
  if (pErr) throw new Error(pErr.message);
  const names = new Map(
    (profiles ?? []).map((p) => [p.id as string, guestLabel(p.display_name as string, p.nickname as string | null)]),
  );
  return rows
    .map((r) => ({ userId: r.user_id, label: names.get(r.user_id) ?? "?", points: r.points }))
    .sort((a, b) => a.label.localeCompare(b.label, "it"));
}

/** Dry run: who would be credited and how much. Writes nothing. */
export function previewBalanceCore(admin: SupabaseClient): Promise<BalanceCredit[]> {
  return runBalance(admin, false);
}

/** Credits the gap as `kind='balance'` bonus rows (idempotent) and notifies the guests. */
export function applyBalanceCore(admin: SupabaseClient): Promise<BalanceCredit[]> {
  return runBalance(admin, true);
}
