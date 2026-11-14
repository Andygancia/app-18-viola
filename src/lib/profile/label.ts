/** Host-side label: the real name, plus the nickname in parentheses when there is one. */
export function guestLabel(displayName: string, nickname: string | null): string {
  return nickname ? `${displayName} (${nickname})` : displayName;
}
