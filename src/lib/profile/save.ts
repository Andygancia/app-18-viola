import type { SupabaseClient } from "@supabase/supabase-js";
import { validateNickname } from "./nickname";

export type SaveProfileError = "length" | "taken" | "invalid_path";
export type SaveProfileResult = { ok: true } | { ok: false; error: SaveProfileError };

function isOwnAvatarPath(userId: string, path: string): boolean {
  const escaped = userId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped}/[0-9a-f-]{36}\\.jpg$`).test(path);
}

/**
 * Saves the guest's nickname and avatar with the guest's own client.
 * avatarPath: a new path in the guest's folder, null to remove, undefined to keep.
 * When the avatar changes, the previous file is deleted after the row is saved.
 */
export async function saveProfileCore(
  supabase: SupabaseClient,
  userId: string,
  input: { nickname: string; avatarPath?: string | null },
): Promise<SaveProfileResult> {
  // Server actions receive untyped data: check the runtime types, not just the TS ones.
  const nickname = validateNickname(input.nickname);
  if (!nickname.ok) return { ok: false, error: "length" };
  const { avatarPath } = input;
  if (
    avatarPath !== undefined &&
    avatarPath !== null &&
    !(typeof avatarPath === "string" && isOwnAvatarPath(userId, avatarPath))
  ) {
    return { ok: false, error: "invalid_path" };
  }

  let previous: string | null = null;
  const row: Record<string, unknown> = { nickname: nickname.value };
  if (avatarPath !== undefined) {
    const { data, error } = await supabase
      .from("profiles")
      .select("avatar_path")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw new Error(`save_profile_failed: ${error.message}`);
    previous = (data?.avatar_path as string | null | undefined) ?? null;
    row.avatar_path = avatarPath;
  }

  const { error } = await supabase.from("profiles").update(row).eq("id", userId);
  if (error) {
    if (error.code === "23505") return { ok: false, error: "taken" };
    if (error.code === "23514") return { ok: false, error: "length" };
    throw new Error(`save_profile_failed: ${error.message}`);
  }

  if (previous && previous !== avatarPath) {
    // Best effort: an orphaned file is harmless and the profile is already saved.
    await supabase.storage.from("avatars").remove([previous]);
  }
  return { ok: true };
}
