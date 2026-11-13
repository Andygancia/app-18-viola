import type { SupabaseClient } from "@supabase/supabase-js";
import { isRateLimitError, SessionError } from "./rate-limit";

/**
 * Signs the given user in on the cookie-backed client without a password.
 * generateLink only returns a token; no email is sent.
 */
export async function createSessionForUser(
  admin: SupabaseClient,
  supabase: SupabaseClient,
  userId: string,
): Promise<void> {
  const { data: userData, error: userErr } = await admin.auth.admin.getUserById(userId);
  const email = userData?.user?.email;
  if (userErr || !email) throw new SessionError("User not found", isRateLimitError(userErr));

  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error || !data?.properties?.hashed_token) throw new SessionError("Could not create login link", isRateLimitError(error));

  const { error: otpErr } = await supabase.auth.verifyOtp({
    type: "magiclink",
    token_hash: data.properties.hashed_token,
  });
  if (otpErr) throw new SessionError("Could not create session", isRateLimitError(otpErr));
}
