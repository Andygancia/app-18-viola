const RATE_LIMIT_CODES = new Set([
  "over_request_rate_limit",
  "over_email_send_rate_limit",
  "over_sms_send_rate_limit",
]);

/** True for Supabase Auth errors caused by rate limiting (HTTP 429 or a rate-limit code). */
export function isRateLimitError(
  error: { status?: number; code?: string } | null | undefined,
): boolean {
  if (!error) return false;
  return error.status === 429 || (!!error.code && RATE_LIMIT_CODES.has(error.code));
}

/** Thrown by createSessionForUser so callers can tell rate limits from other failures. */
export class SessionError extends Error {
  constructor(
    message: string,
    readonly rateLimited: boolean,
  ) {
    super(message);
    this.name = "SessionError";
  }
}
