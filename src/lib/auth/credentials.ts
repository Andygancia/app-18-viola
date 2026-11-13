import { createHmac } from "node:crypto";
export const GUEST_EMAIL_DOMAIN = "ospiti.festa.local";

export function validatePin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

/**
 * Supabase password derived from username + PIN with a server-only secret (PIN_PEPPER),
 * so the PIN cannot be brute-forced against Supabase Auth directly. Read lazily.
 */
export function pinToPassword(pin: string, username: string): string {
  const pepper = process.env.PIN_PEPPER;
  if (!pepper) throw new Error("PIN_PEPPER mancante: impostala nelle variabili d'ambiente");
  const mac = createHmac("sha256", pepper).update(`${username}:${pin}`).digest("hex").slice(0, 32); // bcrypt caps passwords at 72 bytes
  return `festa-pin-${mac}`;
}

export function usernameToEmail(username: string): string {
  return `${username}@${GUEST_EMAIL_DOMAIN}`;
}
