import type { SupabaseClient } from "@supabase/supabase-js";

export type InfoSectionRow = { id: number; title: string | null; body: string | null; is_rule: boolean };

/** Rules and info sections, in order. Plain query so cached readers and other loaders share it. */
export async function listInfoSectionsCore(client: SupabaseClient): Promise<InfoSectionRow[]> {
  const { data } = await client.from("info_sections").select("id, title, body, is_rule").order("position");
  return (data as InfoSectionRow[] | null) ?? [];
}
