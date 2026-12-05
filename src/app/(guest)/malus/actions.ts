"use server";

import { revalidatePath } from "next/cache";
import { contestMalusCore, reportMalusCore, type MalusError } from "@/lib/malus/manage";
import { createClient } from "@/lib/supabase/server";

const GENERIC = "Operazione non riuscita, riprova";

const REPORT_MESSAGES: Partial<Record<MalusError, string>> = {
  duplicate: "Già segnalato, grazie!",
  not_missions_phase: "Le segnalazioni sono aperte solo durante le missioni.",
  self_report: "Non puoi segnalare te stesso.",
  too_many: "Hai fatto troppe segnalazioni: riprova tra qualche minuto.",
};

const CONTEST_MESSAGES: Partial<Record<MalusError, string>> = {
  not_contestable: "Questo malus non si può più contestare.",
  not_missions_phase: "Le contestazioni sono aperte solo durante le missioni.",
  note_too_long: "La nota può avere al massimo 200 caratteri.",
};

/** Points feed the header (my_points) and the leaderboard: refresh them with the malus tab. */
function refresh() {
  revalidatePath("/malus");
  revalidatePath("/home");
  revalidatePath("/leaderboard");
}

export async function reportMalus(input: {
  targetId: string;
  malusTypeId: number;
  note?: string;
}): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await reportMalusCore(supabase, input.targetId, input.malusTypeId, input.note);
  if (error) return { error: REPORT_MESSAGES[error] ?? GENERIC };
  refresh();
  return { error: null };
}

export async function contestMalus(reportId: number, note?: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await contestMalusCore(supabase, reportId, note);
  if (error) return { error: CONTEST_MESSAGES[error] ?? GENERIC };
  refresh();
  return { error: null };
}
