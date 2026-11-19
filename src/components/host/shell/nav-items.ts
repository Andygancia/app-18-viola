/** Icon keys of the host sidebar; HostNav maps each one to a VV18 icon component. */
export type IconName =
  | "dashboard"
  | "phases"
  | "review"
  | "points"
  | "trophy"
  | "people"
  | "target"
  | "calendar"
  | "info"
  | "qr"
  | "camera"
  | "music"
  | "archive"
  | "gear";

export type NavItem = { href: string; label: string; icon: IconName };
export type NavGroup = { title: string; items: NavItem[] };

/** Host sidebar sections, in display order. */
export const NAV_GROUPS: NavGroup[] = [
  {
    title: "Serata",
    items: [
      { href: "/host", label: "Dashboard", icon: "dashboard" },
      { href: "/host/phases", label: "Fasi", icon: "phases" },
      { href: "/host/review", label: "Revisione", icon: "review" },
      { href: "/host/punti", label: "Assegna punti", icon: "points" },
      { href: "/host/leaderboard", label: "Classifica", icon: "trophy" },
    ],
  },
  {
    title: "Preparazione",
    items: [
      { href: "/host/guests", label: "Invitati", icon: "people" },
      { href: "/host/missions", label: "Missioni", icon: "target" },
      { href: "/host/plan", label: "Piano", icon: "calendar" },
      { href: "/host/info", label: "Info", icon: "info" },
      { href: "/host/qr", label: "QR", icon: "qr" },
    ],
  },
  {
    title: "Contenuti",
    items: [
      { href: "/host/photos", label: "Foto", icon: "camera" },
      { href: "/host/songs", label: "Canzoni", icon: "music" },
    ],
  },
  {
    title: "Archivio",
    items: [
      { href: "/host/evenings", label: "Serate", icon: "archive" },
      { href: "/host/settings", label: "Impostazioni", icon: "gear" },
    ],
  },
];

/** `/host` (the dashboard) is active only on itself; every other section also on its sub-pages. */
export function isActive(href: string, pathname: string): boolean {
  if (href === "/host") return pathname === "/host";
  return pathname === href || pathname.startsWith(`${href}/`);
}
