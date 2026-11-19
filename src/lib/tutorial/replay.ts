import type { TutorialPath } from "./steps";

export type ReplayProfile = { is_host: boolean | null; role: string | null; tutorial_done_at: string | null };

export type ReplayTarget =
  | { redirect: "/login" | "/home" }
  | { path: TutorialPath; exitHref: "/home" | "/accesso" | "/host/info" };

/**
 * What `/tutorial` (the replay) shows to whom: hosts preview the guest path, access users the
 * staff path, guests their own path. A guest who has not finished it goes to the first-access gate.
 */
export function replayTarget(profile: ReplayProfile | null): ReplayTarget {
  if (!profile) return { redirect: "/login" };
  if (profile.is_host) return { path: "guest", exitHref: "/host/info" };
  if (profile.role === "access") return { path: "access", exitHref: "/accesso" };
  if (profile.tutorial_done_at === null) return { redirect: "/home" };
  return { path: "guest", exitHref: "/home" };
}
