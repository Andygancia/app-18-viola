import { randomBytes, randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pinToPassword, usernameToEmail, validatePin } from "../auth/credentials";
import { assignLateJoiner } from "../missions/phase";
import { generatePin, normalizeName } from "../auth/name";

export type GuestError = "invalid_name" | "invalid_pin" | "name_taken" | "pin_taken" | "host_code";

/** "access" users only show the entry QR: no missions, groups, check-in or leaderboard. */
export type GuestRole = "guest" | "access";

/** Crypto-backed rng in [0, 1) for PIN generation. */
export function secureRng(): number {
  return randomInt(0, 1_000_000) / 1_000_000;
}

function cleanDisplayName(raw: string): string | null {
  const name = raw.replace(/\s+/g, " ").trim();
  return name.length >= 1 && name.length <= 40 ? name : null;
}

type PgError = { code?: string; message?: string } | null;

function isUnique(error: PgError, constraintHint: string): boolean {
  return error?.code === "23505" && (error.message ?? "").includes(constraintHint);
}

async function takenPins(admin: SupabaseClient): Promise<Set<string>> {
  const { data, error } = await admin.from("guest_pins").select("pin");
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((r) => r.pin as string));
}

/** A free 4-digit PIN for the host form. */
export async function suggestPinCore(admin: SupabaseClient): Promise<string> {
  return generatePin(await takenPins(admin), secureRng);
}

async function cleanupUser(admin: SupabaseClient, id: string): Promise<void> {
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) console.error("cleanup deleteUser failed", id, error);
}

export async function createGuestCore(
  admin: SupabaseClient,
  input: { name: string; pin?: string; isHost?: boolean; role?: GuestRole },
): Promise<{ ok: true; id: string; pin: string } | { ok: false; error: GuestError }> {
  const loginName = normalizeName(input.name);
  const displayName = cleanDisplayName(input.name);
  if (!loginName || !displayName) return { ok: false, error: "invalid_name" };
  if (input.pin !== undefined && !validatePin(input.pin)) {
    return { ok: false, error: "invalid_pin" };
  }
  // Hosts are always "guest" role; anything but "access" falls back to "guest".
  const role: GuestRole = input.role === "access" && !input.isHost ? "access" : "guest";

  const taken = await takenPins(admin);
  const pin = input.pin ?? generatePin(taken, secureRng);
  if (taken.has(pin)) return { ok: false, error: "pin_taken" };
  const { count, error: nameErr } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("login_name", loginName);
  if (nameErr) throw new Error(nameErr.message);
  if ((count ?? 0) > 0) return { ok: false, error: "name_taken" };

  const username = `g_${randomBytes(5).toString("hex")}`;
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: usernameToEmail(username),
    password: pinToPassword(pin, username),
    email_confirm: true,
  });
  if (createErr || !created.user) throw new Error(createErr?.message ?? "create_user_failed");
  const id = created.user.id;

  const { error: profileErr } = await admin.from("profiles").insert({
    id,
    username,
    login_name: loginName,
    display_name: displayName,
    is_host: input.isHost ?? false,
    role,
    checked_in_at: input.isHost ? new Date().toISOString() : null,
  });
  if (profileErr) {
    await cleanupUser(admin, id);
    if (isUnique(profileErr, "login_name")) return { ok: false, error: "name_taken" };
    throw new Error(profileErr.message);
  }
  const { error: pinErr } = await admin.from("guest_pins").insert({ user_id: id, pin });
  if (pinErr) {
    await cleanupUser(admin, id);
    if (pinErr.code === "23505") return { ok: false, error: "pin_taken" };
    throw new Error(pinErr.message);
  }
  // Added after the plan was generated: joins it (any phase). Never assigns directly.
  if (role === "guest" && !input.isHost) {
    try {
      await assignLateJoiner(admin, id);
    } catch (e) {
      console.error("assignLateJoiner failed", e);
    }
  }
  return { ok: true, id, pin };
}

export async function updateGuestCore(
  admin: SupabaseClient,
  input: { id: string; name?: string; pin?: string },
): Promise<{ ok: true } | { ok: false; error: GuestError }> {
  let nameRow: { login_name: string; display_name: string } | null = null;
  if (input.name !== undefined) {
    const loginName = normalizeName(input.name);
    const displayName = cleanDisplayName(input.name);
    if (!loginName || !displayName) return { ok: false, error: "invalid_name" };
    nameRow = { login_name: loginName, display_name: displayName };
  }
  if (input.pin !== undefined) {
    const { data: who, error: whoErr } = await admin
      .from("profiles")
      .select("is_host")
      .eq("id", input.id)
      .maybeSingle();
    if (whoErr) throw new Error(whoErr.message);
    if (who?.is_host) return { ok: false, error: "host_code" };
    if (!validatePin(input.pin)) return { ok: false, error: "invalid_pin" };
  }

  if (nameRow) {
    const { data: clash, error } = await admin
      .from("profiles")
      .select("id")
      .eq("login_name", nameRow.login_name)
      .neq("id", input.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (clash) return { ok: false, error: "name_taken" };
  }

  const { data: target, error: targetErr } = await admin
    .from("profiles")
    .select("username, login_name")
    .eq("id", input.id)
    .maybeSingle();
  if (targetErr) throw new Error(targetErr.message);
  if (!target) throw new Error("guest_not_found");
  const username = target.username as string;

  let oldPin: string | null = null;
  if (input.pin !== undefined) {
    const { data: clash, error } = await admin
      .from("guest_pins")
      .select("user_id")
      .eq("pin", input.pin)
      .neq("user_id", input.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (clash) return { ok: false, error: "pin_taken" };
    const { data: current, error: curErr } = await admin
      .from("guest_pins")
      .select("pin")
      .eq("user_id", input.id)
      .maybeSingle();
    if (curErr) throw new Error(curErr.message);
    oldPin = current?.pin ?? null;
  }

  async function restorePin() {
    if (oldPin === null) return;
    const { error } = await admin.auth.admin.updateUserById(input.id, {
      password: pinToPassword(oldPin, username),
    });
    if (error) console.error("restore password failed", input.id, error);
    const { error: pErr } = await admin
      .from("guest_pins")
      .update({ pin: oldPin })
      .eq("user_id", input.id);
    if (pErr) console.error("restore pin failed", input.id, pErr);
  }

  if (input.pin !== undefined) {
    // Password first, so a failed step never leaves the stored PIN out of sync with the login.
    const { error: pwErr } = await admin.auth.admin.updateUserById(input.id, {
      password: pinToPassword(input.pin, username),
    });
    if (pwErr) throw new Error(pwErr.message);
    const { error: pinErr } =
      oldPin === null
        ? await admin.from("guest_pins").insert({ user_id: input.id, pin: input.pin })
        : await admin.from("guest_pins").update({ pin: input.pin }).eq("user_id", input.id);
    if (pinErr) {
      if (oldPin !== null) {
        const { error } = await admin.auth.admin.updateUserById(input.id, {
          password: pinToPassword(oldPin, username),
        });
        if (error) console.error("restore password failed", input.id, error);
      }
      if (pinErr.code === "23505") return { ok: false, error: "pin_taken" };
      throw new Error(pinErr.message);
    }
  }

  if (nameRow) {
    const { error } = await admin.from("profiles").update(nameRow).eq("id", input.id);
    if (error) {
      await restorePin();
      if (isUnique(error, "login_name")) return { ok: false, error: "name_taken" };
      throw new Error(error.message);
    }
  }

  // A changed PIN or name lets a locked guest retry right away.
  const names = [target.login_name as string];
  if (nameRow) names.push(nameRow.login_name);
  const { error: attErr } = await admin.from("login_attempts").delete().in("login_name", names);
  if (attErr) console.error("login_attempts cleanup failed", attErr);
  return { ok: true };
}

/**
 * Host marks a guest present/absent; during the missions phase their due or waiting plan rows fire now.
 * Access users are never checked in: throws Error("access_user").
 */
export async function setCheckedInCore(
  admin: SupabaseClient,
  userId: string,
  checkedIn: boolean,
): Promise<void> {
  const { data: current, error: roleErr } = await admin
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();
  if (roleErr) throw new Error(roleErr.message);
  if (current?.role === "access") throw new Error("access_user");
  const { data: profile, error } = await admin
    .from("profiles")
    .update({ checked_in_at: checkedIn ? new Date().toISOString() : null })
    .eq("id", userId)
    .select("is_host")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!checkedIn || !profile || profile.is_host) return;
  const { data: settings } = await admin
    .from("event_settings")
    .select("phase")
    .eq("id", 1)
    .maybeSingle();
  if (settings?.phase === "missions") {
    try {
      await assignLateJoiner(admin, userId);
    } catch (e) {
      console.error("assignLateJoiner failed", e);
    }
  }
}

/**
 * Deletes a guest account. Their mission proofs stay (migration 0015 keeps the rows and saves
 * the mission title and label); proof files are never touched. The avatar file is removed.
 */
export async function deleteGuestCore(admin: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await admin
    .from("profiles")
    .select("is_host")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data?.is_host) throw new Error("cannot_delete_host");
  const { error: delErr } = await admin.auth.admin.deleteUser(id);
  if (delErr) throw new Error(delErr.message);
  // Avatar files: everything in this guest's own folder (the current one and any stray upload),
  // never outside it. The account is already gone; a leftover file is removed by Reset serata.
  const { data: files, error: listErr } = await admin.storage.from("avatars").list(id);
  if (listErr) {
    console.error("deleteGuest: avatars not listed", id, listErr.message);
    return;
  }
  const paths = (files ?? []).filter((f) => f.id !== null).map((f) => `${id}/${f.name}`);
  if (paths.length) {
    const { error: rmErr } = await admin.storage.from("avatars").remove(paths);
    if (rmErr) console.error("deleteGuest: avatars not removed", id, rmErr.message);
  }
}

/** Host moderation: removes a guest's nickname (the guest sees the setup screen again). */
export async function clearGuestNicknameCore(admin: SupabaseClient, userId: string): Promise<void> {
  const { error } = await admin.from("profiles").update({ nickname: null }).eq("id", userId);
  if (error) throw new Error(error.message);
}

/** Host moderation: removes a guest's avatar file and clears the path. */
export async function clearGuestAvatarCore(admin: SupabaseClient, userId: string): Promise<void> {
  const { data, error } = await admin
    .from("profiles")
    .select("avatar_path")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const path = data?.avatar_path as string | null | undefined;
  // Only ever delete inside this guest's own folder, even if the column were tampered with.
  if (path && path.startsWith(`${userId}/`)) {
    const { error: rmErr } = await admin.storage.from("avatars").remove([path]);
    if (rmErr) throw new Error(rmErr.message);
  }
  const { error: upErr } = await admin.from("profiles").update({ avatar_path: null }).eq("id", userId);
  if (upErr) throw new Error(upErr.message);
}
