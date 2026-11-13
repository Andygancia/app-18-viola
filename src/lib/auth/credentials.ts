export const GUEST_EMAIL_DOMAIN = "ospiti.festa.local";

export function validatePin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

/** Supabase password derived from the PIN (Auth requires at least 6 characters). */
export function pinToPassword(pin: string): string {
  return `festa-pin-${pin}`;
}

export function usernameToEmail(username: string): string {
  return `${username}@${GUEST_EMAIL_DOMAIN}`;
}
