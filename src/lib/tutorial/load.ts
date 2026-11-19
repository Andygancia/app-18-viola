import type { SupabaseClient } from "@supabase/supabase-js";
import type { InfoSection } from "@/components/guest/RulesCard";
import { listInfoSectionsCore } from "@/lib/info/sections";
import { listMalusTypesCore, type MalusType } from "@/lib/malus/manage";
import { DEFAULT_WELCOME } from "./steps";

export type TutorialData = {
  welcome: { title: string; body: string };
  sections: InfoSection[];
  malusTypes: MalusType[];
};

/** Everything the tutorial screens read: welcome text, rules/info sections, malus catalog. */
export async function loadTutorialData(supabase: SupabaseClient): Promise<TutorialData> {
  const [settings, sections, malusTypes] = await Promise.all([
    supabase.from("event_settings").select("welcome_text").eq("id", 1).maybeSingle(),
    listInfoSectionsCore(supabase),
    listMalusTypesCore(supabase).catch(() => [] as MalusType[]),
  ]);
  const custom = ((settings.data?.welcome_text as string | null | undefined) ?? "").trim();
  return {
    welcome: { title: DEFAULT_WELCOME.title, body: custom || DEFAULT_WELCOME.body },
    sections,
    malusTypes,
  };
}
