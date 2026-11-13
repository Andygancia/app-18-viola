import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pinToPassword, usernameToEmail, validatePin } from "../auth/credentials";
import { generatePin, normalizeName } from "../auth/name";

export type GuestError = "invalid_name" | "invalid_pin" | "name_taken" | "pin_taken";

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
  return generatePin(await takenPins(admin));
}

export async function createGuestCore(
  admin: SupabaseClient,
  input: { name: string; pin?: string; isHost?: boolean },
): Promise<{ ok: true; id: string; pin: string } | { ok: false; error: GuestError }> {
  const loginName = normalizeName(input.name);
  if (!loginName) return { ok: false, error: "invalid_name" };
  if (input.pin !== undefined && !validatePin(input.pin)) {
    return { ok: false, error: "invalid_pin" };
  }

  const taken = await takenPins(admin);
  const pin = input.pin ?? generatePin(taken);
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
    password: pinToPassword(pin),
    email_confirm: true,
  });
  if (createErr || !created.user) throw new Error(createErr?.message ?? "create_user_failed");
  const id = created.user.id;

  const { error: profileErr } = await admin.from("profiles").insert({
    id,
    username,
    login_name: loginName,
    display_name: input.name.replace(/\s+/g, " ").trim(),
    is_host: input.isHost ?? false,
    checked_in_at: input.isHost ? new Date().toISOString() : null,
  });
  if (profileErr) {
    await admin.auth.admin.deleteUser(id);
    if (isUnique(profileErr, "login_name")) return { ok: false, error: "name_taken" };
    throw new Error(profileErr.message);
  }
  const { error: pinErr } = await admin.from("guest_pins").insert({ user_id: id, pin });
  if (pinErr) {
    await admin.auth.admin.deleteUser(id);
    if (pinErr.code === "23505") return { ok: false, error: "pin_taken" };
    throw new Error(pinErr.message);
  }
  return { ok: true, id, pin };
}

export async function updateGuestCore(
  admin: SupabaseClient,
  input: { id: string; name?: string; pin?: string },
): Promise<{ ok: true } | { ok: false; error: GuestError }> {
  const row: Record<string, string> = {};
  if (input.name !== undefined) {
    const loginName = normalizeName(input.name);
    if (!loginName) return { ok: false, error: "invalid_name" };
    const { data: clash, error } = await admin
      .from("profiles")
      .select("id")
      .eq("login_name", loginName)
      .neq("id", input.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (clash) return { ok: false, error: "name_taken" };
    row.login_name = loginName;
    row.display_name = input.name.replace(/\s+/g, " ").trim();
  }
  if (input.pin !== undefined) {
    if (!validatePin(input.pin)) return { ok: false, error: "invalid_pin" };
    const { data: clash, error } = await admin
      .from("guest_pins")
      .select("user_id")
      .eq("pin", input.pin)
      .neq("user_id", input.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (clash) return { ok: false, error: "pin_taken" };
  }

  if (Object.keys(row).length > 0) {
    const { error } = await admin.from("profiles").update(row).eq("id", input.id);
    if (error) {
      if (isUnique(error, "login_name")) return { ok: false, error: "name_taken" };
      throw new Error(error.message);
    }
  }
  if (input.pin !== undefined) {
    const { error: pinErr } = await admin
      .from("guest_pins")
      .update({ pin: input.pin })
      .eq("user_id", input.id);
    if (pinErr) {
      if (pinErr.code === "23505") return { ok: false, error: "pin_taken" };
      throw new Error(pinErr.message);
    }
    const { error: pwErr } = await admin.auth.admin.updateUserById(input.id, {
      password: pinToPassword(input.pin),
    });
    if (pwErr) throw new Error(pwErr.message);
  }
  return { ok: true };
}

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
}
