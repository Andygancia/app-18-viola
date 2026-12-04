"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { changeHostCodeCore } from "@/lib/auth/host-code";
import { requireHostForAction } from "@/lib/auth/require-host";
import {
  createGuestCore,
  deleteGuestCore,
  setCheckedInCore,
  suggestPinCore,
  updateGuestCore,
  clearGuestAvatarCore,
  clearGuestNicknameCore,
  type GuestError,
  type GuestRole,
} from "@/lib/guests/manage";
import { moveGuestToGroupCore } from "@/lib/guests/move-group";
import { setUserDisabledCore, type DisableError } from "@/lib/guests/disable";
import { isResetConfirmed, resetEveningCore } from "@/lib/evenings/reset";
import { decideDuelVoteCore } from "@/lib/missions/vote";
import { unlockLoginCore } from "@/lib/auth/unlock";
import { deleteProofCore } from "@/lib/missions/delete-proof";
import { removeEveningPhotos } from "@/lib/evenings/photos";
import { saveEveningCore, type SaveEveningResult } from "@/lib/evenings/save";
import { setMissionAudienceCore, type Audience } from "@/lib/missions/audience";
import { deleteMissionCore, missionDeleteInfoCore } from "@/lib/missions/delete";
import { upsertMissionCore, type MissionInput } from "@/lib/missions/manage";
import { PLAN_NOT_GENERATED, startMissionsPhase } from "@/lib/missions/phase";
import {
  deleteMalusTypeCore,
  hostAssignMalusCore,
  reviewMalusCore,
  upsertMalusTypeCore,
  type MalusError,
} from "@/lib/malus/manage";
import { applyBalanceCore, previewBalanceCore, type BalanceCredit } from "@/lib/points/balance";
import { awardBonusCore, revokeBonusCore, type BonusError } from "@/lib/bonus/manage";
import {
  setBackBoardedCore,
  setGuestShuttleCore,
  setAllShuttleCore,
  setShuttleModeCore,
  setShuttleReturnAtCore,
  type ShuttleMode,
} from "@/lib/access/shuttle";
import { romeLocalToUtcIso } from "@/lib/access/rome-time";
import { editPlanRowCore, generatePlanCore, setPlanWindowCore } from "@/lib/plan/manage";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Phase } from "@/lib/types";

function fail(message: string): never {
  throw new Error(message);
}

export async function setCheckedIn(userId: string, checkedIn: boolean): Promise<void> {
  await requireHostForAction();
  // Authenticated users cannot update checked_in_at: use the service role after the host check.
  await setCheckedInCore(createAdminClient(), userId, checkedIn);
  revalidatePath("/host", "layout");
}

export async function setSongPlayed(id: number, played: boolean): Promise<void> {
  const { supabase } = await requireHostForAction();
  const { error } = await supabase.from("song_requests").update({ played }).eq("id", id);
  if (error) fail(error.message);
  revalidatePath("/host", "layout");
}

export async function upsertInfoSection(input: {
  id?: number;
  title: string;
  body: string;
  position: number;
  isRule: boolean;
}): Promise<void> {
  const { supabase } = await requireHostForAction();
  const row = {
    title: input.title.trim(),
    body: input.body,
    position: Number.isFinite(input.position) ? Math.trunc(input.position) : 0,
    is_rule: input.isRule,
  };
  const { error } =
    input.id !== undefined
      ? await supabase.from("info_sections").update(row).eq("id", input.id)
      : await supabase.from("info_sections").insert(row);
  if (error) fail(error.message);
  revalidatePath("/host/info");
  revalidatePath("/home");
}

export async function deleteInfoSection(id: number): Promise<void> {
  const { supabase } = await requireHostForAction();
  const { error } = await supabase.from("info_sections").delete().eq("id", id);
  if (error) fail(error.message);
  revalidatePath("/host/info");
  revalidatePath("/home");
}

export async function updateBonusPointsText(text: string): Promise<void> {
  const { supabase } = await requireHostForAction();
  const value = text.trim();
  if (value.length > 4000) fail("Testo troppo lungo");
  const { error } = await supabase.from("event_settings").update({ bonus_points_text: value }).eq("id", 1);
  if (error) fail(error.message);
  revalidatePath("/host/info");
}

export async function updateWelcomeText(text: string): Promise<void> {
  const { supabase } = await requireHostForAction();
  const value = text.trim();
  if (value.length > 4000) fail("Testo troppo lungo");
  const { error } = await supabase.from("event_settings").update({ welcome_text: value }).eq("id", 1);
  if (error) fail(error.message);
  revalidatePath("/host/info");
}

export async function updateSettings(
  patch: Partial<{
    individualPerPlayer: number;
    groupSize: number;
    maxSongsPerGuest: number;
    leaderboardVisible: boolean;
  }>,
): Promise<void> {
  const { supabase } = await requireHostForAction();
  const row: Record<string, string | number | boolean> = {};

  const ints: [keyof typeof patch, string, number][] = [
    ["individualPerPlayer", "individual_per_player", 1],
    ["groupSize", "group_size", 2],
    ["maxSongsPerGuest", "max_songs_per_guest", 1],
  ];
  for (const [key, column, min] of ints) {
    const value = patch[key];
    if (value === undefined) continue;
    if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
      fail(`invalid_${column}`);
    }
    row[column] = value;
  }
  if (patch.leaderboardVisible !== undefined) row.leaderboard_visible = patch.leaderboardVisible;

  if (Object.keys(row).length === 0) return;
  const { error } = await supabase.from("event_settings").update(row).eq("id", 1);
  if (error) fail(error.message);
  revalidatePath("/host", "layout");
}

export async function setPhase(
  phase: Phase,
): Promise<
  { players: number; groups: number; assignments: number } | { error: "plan_not_generated" } | void
> {
  const { supabase } = await requireHostForAction();
  if (phase === "missions") {
    let summary: { players: number; groups: number; assignments: number };
    try {
      summary = await startMissionsPhase(createAdminClient());
    } catch (e) {
      // Returned, not thrown: production builds hide thrown server-action messages.
      if (e instanceof Error && e.message === PLAN_NOT_GENERATED) return { error: PLAN_NOT_GENERATED };
      throw e;
    }
    revalidatePath("/host", "layout");
    revalidatePath("/home");
    return summary;
  }
  if (phase !== "finished" && phase !== "arrival") fail("invalid_phase");
  const { error } = await supabase.from("event_settings").update({ phase }).eq("id", 1);
  if (error) fail(error.message);
  revalidatePath("/host", "layout");
  revalidatePath("/home");
}

export async function upsertMission(
  input: MissionInput & { audience?: { audience: Audience; userIds: string[] } },
): Promise<{ id: number; audienceError?: true }> {
  const { supabase } = await requireHostForAction();
  const { audience, ...mission } = input;
  const res = await upsertMissionCore(supabase, mission, createAdminClient());
  if (!res.ok) fail(res.error);
  let audienceError: true | undefined;
  if (audience && mission.kind !== "specific") {
    try {
      const set = await setMissionAudienceCore(supabase, { missionId: res.id, ...audience });
      if (!set.ok) {
        console.error("upsertMission audience", res.id, set);
        audienceError = true;
      }
    } catch (e) {
      console.error("upsertMission audience", res.id, e);
      audienceError = true;
    }
  }
  revalidatePath("/host/missions");
  revalidatePath("/home");
  return audienceError ? { id: res.id, audienceError } : { id: res.id };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function reviewSubmission(
  id: string,
  decision: "approved" | "rejected",
): Promise<void> {
  const { supabase } = await requireHostForAction();
  if (typeof id !== "string" || !UUID_RE.test(id)) fail("invalid");
  if (decision !== "approved" && decision !== "rejected") fail("invalid");
  const { error } = await supabase
    .from("submissions")
    .update({ status: decision, reviewed_at: new Date().toISOString() })
    .eq("id", id);
  if (error) fail(error.message);
  revalidatePath("/host", "layout");
  revalidatePath("/home");
}

/** Tied duel vote: the host picks the winning assignment; the other proof is rejected. */
export async function decideDuelVote(pollId: number, winnerAssignmentId: number): Promise<void> {
  const { supabase } = await requireHostForAction();
  if (!Number.isSafeInteger(pollId) || !Number.isSafeInteger(winnerAssignmentId)) fail("invalid");
  const ok = await decideDuelVoteCore(supabase, pollId, winnerAssignmentId);
  if (!ok) fail("not_decidable");
  revalidatePath("/host/review");
  revalidatePath("/host", "layout");
  revalidatePath("/home");
}

/** Deletes a proof photo and its submission: points removed, mission back to "da fare". */
export async function deleteProof(id: string): Promise<{ ok: true } | { ok: false; error: "not_found" }> {
  await requireHostForAction();
  if (typeof id !== "string" || !UUID_RE.test(id)) fail("invalid");
  const result = await deleteProofCore(createAdminClient(), id);
  revalidatePath("/host", "layout");
  revalidatePath("/home");
  return result;
}

/** Recipients and proofs a mission delete would touch (for the confirm dialog). */
export async function missionDeleteInfo(id: number): Promise<{ recipients: number; proofs: number }> {
  const { supabase } = await requireHostForAction();
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) fail("invalid");
  return missionDeleteInfoCore(supabase, id);
}

/** Deletes a mission and its assignments; proofs stay, labelled with the mission title. */
export async function deleteMission(id: number): Promise<{ ok: true } | { ok: false; error: "not_found" }> {
  const { supabase } = await requireHostForAction();
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) fail("invalid");
  const result = await deleteMissionCore(supabase, id);
  for (const p of ["/host/missions", "/home", "/host/photos", "/host/leaderboard", "/host/plan"]) {
    revalidatePath(p);
  }
  return result;
}

export async function clearGuestNickname(id: string): Promise<void> {
  await requireHostForAction();
  if (typeof id !== "string" || !UUID_RE.test(id)) fail("invalid");
  await clearGuestNicknameCore(createAdminClient(), id);
  revalidatePath("/host", "layout");
  revalidatePath("/home");
  revalidatePath("/leaderboard");
}

export async function clearGuestAvatar(id: string): Promise<void> {
  await requireHostForAction();
  if (typeof id !== "string" || !UUID_RE.test(id)) fail("invalid");
  await clearGuestAvatarCore(createAdminClient(), id);
  revalidatePath("/host", "layout");
  revalidatePath("/home");
  revalidatePath("/leaderboard");
}

export async function getProofUrl(path: string): Promise<string> {
  const { supabase } = await requireHostForAction();
  const { data, error } = await supabase.storage.from("proofs").createSignedUrl(path, 3600);
  if (error || !data) fail(error?.message ?? "no_url");
  return data.signedUrl;
}

type GuestResult = { ok: true } | { ok: false; error: GuestError };

export async function createGuest(input: {
  name: string;
  pin?: string;
  role?: GuestRole;
}): Promise<{ ok: true; id: string; pin: string } | { ok: false; error: GuestError }> {
  await requireHostForAction();
  const res = await createGuestCore(createAdminClient(), {
    name: input.name,
    pin: input.pin,
    role: input.role === "access" ? "access" : "guest",
  });
  if (res.ok) revalidatePath("/host", "layout");
  return res;
}

export async function updateGuest(input: {
  id: string;
  name?: string;
  pin?: string;
}): Promise<GuestResult> {
  await requireHostForAction();
  const res = await updateGuestCore(createAdminClient(), input);
  if (res.ok) revalidatePath("/host", "layout");
  return res;
}

export async function changeHostCode(input: {
  current: string;
  next: string;
}): Promise<{ error: string | null }> {
  const { userId, supabase } = await requireHostForAction();
  // Verify the current code on a throwaway client: it must never touch the session cookies.
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const res = await changeHostCodeCore(
    createAdminClient(),
    (email, password) => client.auth.signInWithPassword({ email, password }),
    userId,
    String(input.current),
    String(input.next),
  );
  // Revoke only the throwaway session (scope "local" = this client's own session, not the host's browser).
  const { error: outErr } = await client.auth.signOut({ scope: "local" });
  // session_not_found is expected after a successful change (the password update revokes it).
  if (outErr && (outErr as { code?: string }).code !== "session_not_found") {
    console.error("changeHostCode signOut failed", outErr);
  }
  if (!res.ok) {
    if (res.error === "locked") return { error: "Troppi tentativi, riprova tra qualche minuto" };
    if (res.error === "wrong_code") return { error: "Codice attuale errato" };
    if (res.error === "invalid_code") return { error: "Il nuovo codice deve avere 8 cifre" };
    throw new Error("forbidden");
  }
  // The password update revoked every session of this host: end the browser one explicitly.
  const { error: ownErr } = await supabase.auth.signOut({ scope: "local" });
  if (ownErr && (ownErr as { code?: string }).code !== "session_not_found") {
    console.error("changeHostCode own signOut failed", ownErr);
  }
  redirect("/login?codice=cambiato");
}

export async function deleteGuest(id: string): Promise<void> {
  await requireHostForAction();
  await deleteGuestCore(createAdminClient(), id);
  revalidatePath("/host", "layout");
}

export async function setUserDisabled(
  id: string,
  disabled: boolean,
): Promise<{ ok: true } | { ok: false; error: DisableError }> {
  await requireHostForAction();
  if (typeof id !== "string" || !UUID_RE.test(id)) fail("invalid");
  const res = await setUserDisabledCore(createAdminClient(), id, disabled === true);
  revalidatePath("/host", "layout");
  return res;
}

export async function suggestPin(): Promise<string> {
  await requireHostForAction();
  return suggestPinCore(createAdminClient());
}

export async function saveEvening(input: {
  name: string;
  eventDate: string;
}): Promise<SaveEveningResult> {
  const { supabase } = await requireHostForAction();
  const res = await saveEveningCore(supabase, input);
  if (res.ok) revalidatePath("/host/evenings");
  return res;
}

export async function deleteSavedEvening(id: number): Promise<void> {
  const { supabase } = await requireHostForAction();
  if (!Number.isInteger(id)) fail("invalid");
  // Files first: if their removal fails the evening stays, so they are never orphaned.
  await removeEveningPhotos(supabase, id);
  const { error } = await supabase.from("saved_evenings").delete().eq("id", id);
  if (error) fail(error.message);
  revalidatePath("/host/evenings");
}

export async function resetEvening(
  confirmText: string,
): Promise<
  { ok: true; guestsRemoved: number; guestsFailed: number; photosRemoved: number } | { ok: false; error: "confirm_mismatch" }
> {
  await requireHostForAction();
  if (!isResetConfirmed(confirmText)) return { ok: false, error: "confirm_mismatch" };
  const res = await resetEveningCore(createAdminClient());
  revalidatePath("/host", "layout");
  revalidatePath("/home");
  return { ok: true, ...res };
}

const BONUS_MESSAGES: Record<BonusError, string> = {
  no_guests: "Scegli almeno un invitato.",
  invalid_points: "I punti devono essere un numero intero da 1 a 1000.",
  invalid_guest: "Uno degli invitati scelti non può ricevere bonus. Ricarica la pagina.",
};

export async function awardBonus(
  userIds: string[],
  points: number,
): Promise<{ error: string | null }> {
  await requireHostForAction();
  if (!Array.isArray(userIds) || !userIds.every((u) => typeof u === "string" && UUID_RE.test(u))) {
    return { error: BONUS_MESSAGES.invalid_guest };
  }
  const { error } = await awardBonusCore(createAdminClient(), userIds, points);
  revalidatePath("/host", "layout");
  return { error: error ? BONUS_MESSAGES[error] : null };
}

export async function revokeBonus(id: number): Promise<void> {
  await requireHostForAction();
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) fail("invalid");
  await revokeBonusCore(createAdminClient(), id);
  revalidatePath("/host", "layout");
}

export async function previewBalance(): Promise<BalanceCredit[]> {
  await requireHostForAction();
  return previewBalanceCore(createAdminClient());
}

export async function applyBalance(): Promise<{ credited: number } | { error: string }> {
  await requireHostForAction();
  try {
    const credits = await applyBalanceCore(createAdminClient());
    revalidatePath("/host", "layout");
    return { credited: credits.length };
  } catch (e) {
    // Errors thrown by actions lose their message in production: return it instead.
    if (e instanceof Error && e.message.includes("wrong_phase")) {
      return { error: "Il bilanciamento si può fare solo a serata finita." };
    }
    throw e;
  }
}

const MALUS_MESSAGES: Partial<Record<MalusError, string>> = {
  invalid_state: "Questa segnalazione è già stata gestita. Ricarica la pagina.",
  invalid_points: "I punti devono essere un numero intero da 1 a 1000.",
  invalid_title: "Scrivi il nome del malus (max 80 caratteri).",
  no_guests: "Scegli almeno un invitato.",
  invalid_guest: "Uno degli invitati scelti non può ricevere malus. Ricarica la pagina.",
  invalid_malus: "Questo malus non esiste più. Ricarica la pagina.",
  note_too_long: "La nota è troppo lunga.",
  not_found: "Segnalazione non trovata. Ricarica la pagina.",
};
const malusMessage = (e: MalusError | null): string | null =>
  e ? (MALUS_MESSAGES[e] ?? "Operazione non riuscita. Ricarica la pagina.") : null;

const isId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

export async function upsertMalusType(input: {
  id?: number;
  title: string;
  points: number;
  position: number;
}): Promise<{ error: string | null }> {
  await requireHostForAction();
  if (input.id !== undefined && !isId(input.id)) fail("invalid");
  if (typeof input.title !== "string" || typeof input.points !== "number" || !Number.isSafeInteger(input.position)) {
    fail("invalid");
  }
  const { error } = await upsertMalusTypeCore(createAdminClient(), input);
  revalidatePath("/host", "layout");
  return { error: malusMessage(error) };
}

export async function deleteMalusType(id: number): Promise<void> {
  await requireHostForAction();
  if (!isId(id)) fail("invalid");
  await deleteMalusTypeCore(createAdminClient(), id);
  revalidatePath("/host", "layout");
}

export async function assignMalus(
  userIds: string[],
  malusTypeId: number,
  note: string,
): Promise<{ error: string | null }> {
  await requireHostForAction();
  if (!Array.isArray(userIds) || !userIds.every((u) => typeof u === "string" && UUID_RE.test(u))) {
    return { error: MALUS_MESSAGES.invalid_guest! };
  }
  if (!isId(malusTypeId)) return { error: MALUS_MESSAGES.invalid_malus! };
  const { error } = await hostAssignMalusCore(
    createAdminClient(),
    userIds,
    malusTypeId,
    typeof note === "string" ? note : undefined,
  );
  revalidatePath("/host", "layout");
  return { error: malusMessage(error) };
}

export async function reviewMalus(
  reportId: number,
  decision: "annul" | "confirm",
): Promise<{ error: string | null }> {
  await requireHostForAction();
  if (!isId(reportId) || (decision !== "annul" && decision !== "confirm")) fail("invalid");
  const { error } = await reviewMalusCore(createAdminClient(), reportId, decision);
  revalidatePath("/host", "layout");
  return { error: malusMessage(error) };
}

const MODES: readonly string[] = ["auto", "none", "out", "back"];

export async function setShuttleMode(mode: ShuttleMode): Promise<void> {
  await requireHostForAction();
  if (typeof mode !== "string" || !MODES.includes(mode)) fail("invalid");
  await setShuttleModeCore(createAdminClient(), mode);
  revalidatePath("/host", "layout");
}

/** `local` is a datetime-local value in Europe/Rome, or null to clear the return time. */
export async function setShuttleReturnAt(local: string | null): Promise<void> {
  await requireHostForAction();
  let iso: string | null = null;
  if (local !== null) {
    if (typeof local !== "string") fail("invalid");
    iso = romeLocalToUtcIso(local);
    if (iso === null) fail("invalid");
  }
  await setShuttleReturnAtCore(createAdminClient(), iso);
  revalidatePath("/host", "layout");
}

export async function setAllShuttle(field: "out" | "back"): Promise<void> {
  await requireHostForAction();
  if (field !== "out" && field !== "back") fail("invalid");
  await setAllShuttleCore(createAdminClient(), field, true);
  revalidatePath("/host", "layout");
}

export async function setGuestShuttle(
  userId: string,
  patch: { out?: boolean; back?: boolean },
): Promise<void> {
  await requireHostForAction();
  if (typeof userId !== "string" || !UUID_RE.test(userId)) fail("invalid");
  if (!patch || typeof patch !== "object") fail("invalid");
  for (const v of [patch.out, patch.back]) {
    if (v !== undefined && typeof v !== "boolean") fail("invalid");
  }
  const { error } = await setGuestShuttleCore(createAdminClient(), userId, {
    out: patch.out,
    back: patch.back,
  });
  if (error) fail(error);
  revalidatePath("/host", "layout");
}

export async function setBackBoardedByHost(guestId: string, boarded: boolean): Promise<void> {
  await requireHostForAction();
  if (typeof guestId !== "string" || !UUID_RE.test(guestId)) fail("invalid");
  if (typeof boarded !== "boolean") fail("invalid");
  const { error } = await setBackBoardedCore(createAdminClient(), { kind: "host" }, guestId, boarded);
  if (error) fail(error);
  revalidatePath("/host", "layout");
}

const MOVE_MESSAGES = {
  not_allowed: "Le squadre si cambiano solo prima del gioco.",
  not_found: "Squadra o invitato non trovati.",
} as const;

export async function moveGuestToGroup(userId: string, groupId: number): Promise<{ error: string | null }> {
  await requireHostForAction();
  if (typeof userId !== "string" || !UUID_RE.test(userId)) fail("invalid");
  if (typeof groupId !== "number" || !Number.isSafeInteger(groupId) || groupId <= 0) fail("invalid");
  const { error } = await moveGuestToGroupCore(createAdminClient(), userId, groupId);
  revalidatePath("/host", "layout");
  return { error: error ? MOVE_MESSAGES[error] : null };
}

export type PlanActionResult =
  | { ok: true }
  | {
      ok: false;
      error:
        | "invalid"
        | "not_allowed"
        | "not_found"
        | "wrong_phase"
        | "already_started"
        | "leftover_assignments"
        | "no_window"
        | "duplicate";
    };

/** Both values are datetime-local strings in Europe/Rome, or both null to clear the window. */
export async function setPlanWindow(
  startLocal: string | null,
  endLocal: string | null,
): Promise<PlanActionResult> {
  await requireHostForAction();
  let start: string | null = null;
  let end: string | null = null;
  if (startLocal !== null || endLocal !== null) {
    if (typeof startLocal !== "string" || typeof endLocal !== "string") return { ok: false, error: "invalid" };
    start = romeLocalToUtcIso(startLocal);
    end = romeLocalToUtcIso(endLocal);
    if (start === null || end === null) return { ok: false, error: "invalid" };
  }
  const res = await setPlanWindowCore(createAdminClient(), start, end);
  if (res.error) return { ok: false, error: res.error };
  revalidatePath("/host/plan");
  return { ok: true };
}

export async function generatePlan(): Promise<PlanActionResult> {
  await requireHostForAction();
  const res = await generatePlanCore(createAdminClient());
  if (res.error) return { ok: false, error: res.error };
  revalidatePath("/host", "layout");
  return { ok: true };
}

export async function editPlanRow(
  id: number,
  patch: { plannedLocal?: string; userId?: string; userId2?: string; groupId?: number },
): Promise<PlanActionResult> {
  await requireHostForAction();
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) return { ok: false, error: "invalid" };
  if (typeof patch !== "object" || patch === null) return { ok: false, error: "invalid" };
  const core: { plannedAt?: string; userId?: string; userId2?: string; groupId?: number } = {};
  if (patch.plannedLocal !== undefined) {
    const iso = typeof patch.plannedLocal === "string" ? romeLocalToUtcIso(patch.plannedLocal) : null;
    if (iso === null) return { ok: false, error: "invalid" };
    core.plannedAt = iso;
  }
  if (patch.userId !== undefined) {
    if (typeof patch.userId !== "string" || !UUID_RE.test(patch.userId)) return { ok: false, error: "invalid" };
    core.userId = patch.userId;
  }
  if (patch.userId2 !== undefined) {
    if (typeof patch.userId2 !== "string" || !UUID_RE.test(patch.userId2)) return { ok: false, error: "invalid" };
    core.userId2 = patch.userId2;
  }
  if (patch.groupId !== undefined) {
    if (typeof patch.groupId !== "number" || !Number.isSafeInteger(patch.groupId)) return { ok: false, error: "invalid" };
    core.groupId = patch.groupId;
  }
  const res = await editPlanRowCore(createAdminClient(), id, core);
  if (res.error) return { ok: false, error: res.error };
  revalidatePath("/host/plan");
  return { ok: true };
}

/** Clears the PIN lock (timed or permanent) of a guest. */
export async function unlockLogin(userId: string): Promise<void> {
  await requireHostForAction();
  if (typeof userId !== "string" || !UUID_RE.test(userId)) fail("invalid");
  await unlockLoginCore(createAdminClient(), userId);
  revalidatePath("/host", "layout");
}
