export const GUEST_EMAIL_DOMAIN = "ospiti.festa.local";

export function normalizeUsername(raw: string): string | null {
  const username = raw.trim().toLowerCase();
  return /^[a-z0-9_.]{3,20}$/.test(username) ? username : null;
}

export function validatePin(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

export function usernameToEmail(username: string): string {
  return `${username}@${GUEST_EMAIL_DOMAIN}`;
}
