import type { ReactNode } from "react";

export type IconProps = { className?: string; size?: number };

/** Thin-line VV18 icon: 24×24 grid, stroke 1.6, currentColor. Decorative (aria-hidden). */
function makeIcon(name: string, children: ReactNode) {
  function Icon({ className, size = 18 }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        className={className}
      >
        {children}
      </svg>
    );
  }
  Icon.displayName = name;
  return Icon;
}

export const IconGear = makeIcon(
  "IconGear",
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </>,
);

export const IconRules = makeIcon(
  "IconRules",
  <>
    <rect x="5" y="3" width="14" height="18" rx="2" />
    <path d="M9 8h6M9 12h6M9 16h4" />
  </>,
);

export const IconMusic = makeIcon(
  "IconMusic",
  <>
    <path d="M9 18V5l11-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="17" cy="16" r="3" />
  </>,
);

export const IconLock = makeIcon(
  "IconLock",
  <>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </>,
);

export const IconBell = makeIcon(
  "IconBell",
  <>
    <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.7 21a2 2 0 0 1-3.4 0" />
  </>,
);

export const IconFace = makeIcon(
  "IconFace",
  <>
    <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" />
    <path d="M9 9v1M15 9v1M12 9v4h-1M9.5 16a3.5 3.5 0 0 0 5 0" />
  </>,
);

export const IconSound = makeIcon(
  "IconSound",
  <>
    <path d="M11 5 6 9H3v6h3l5 4z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
  </>,
);

// "Animazioni ridotte" row (not in the mockup): a dot with motion lines, same grid and stroke.
export const IconMotion = makeIcon(
  "IconMotion",
  <>
    <circle cx="15" cy="12" r="5" />
    <path d="M3 9h5M2 12h5M3 15h5" />
  </>,
);

export const IconPhoto = makeIcon(
  "IconPhoto",
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </>,
);

// Not in the mockup: drawn on the same grid and stroke.
export const IconCheck = makeIcon("IconCheck", <path d="M5 12.5l4.5 4.5L19 7" />);

export const IconClock = makeIcon(
  "IconClock",
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </>,
);

export const IconChevron = makeIcon("IconChevron", <path d="M9 6l6 6-6 6" />);

// Leaderboard tab once the results are revealed (the mockup only shows the locked state).
export const IconPodium = makeIcon(
  "IconPodium",
  <>
    <path d="M9 21V9h6v12M3 21v-7h6M15 21v-5h6v5M2 21h20" />
  </>,
);

/** Crosshair: individual missions. */
export const IconTarget = makeIcon(
  "IconTarget",
  <>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="2" />
    <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
  </>,
);

/** Open padlock: secret (specific) missions. */
export const IconUnlock = makeIcon(
  "IconUnlock",
  <>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 7.5-2" />
  </>,
);

/** Two people: group missions. */
export const IconGroup = makeIcon(
  "IconGroup",
  <>
    <circle cx="9" cy="8" r="3" />
    <circle cx="17" cy="9" r="2.5" />
    <path d="M3 20a6 6 0 0 1 12 0M15 20a4.5 4.5 0 0 1 6-4" />
  </>,
);

// Host sidebar icons (not in the mockup): drawn on the same grid and stroke.

/** Four tiles: host dashboard. */
export const IconGrid = makeIcon(
  "IconGrid",
  <>
    <rect x="4" y="4" width="7" height="7" rx="1.5" />
    <rect x="13" y="4" width="7" height="7" rx="1.5" />
    <rect x="4" y="13" width="7" height="7" rx="1.5" />
    <rect x="13" y="13" width="7" height="7" rx="1.5" />
  </>,
);

/** Stacked layers: evening phases. */
export const IconLayers = makeIcon(
  "IconLayers",
  <>
    <path d="M12 3 3 8l9 5 9-5z" />
    <path d="M3 12.5l9 5 9-5M3 17l9 5 9-5" />
  </>,
);

/** Checked box: proof review. */
export const IconCheckSquare = makeIcon(
  "IconCheckSquare",
  <>
    <rect x="4" y="4" width="16" height="16" rx="3" />
    <path d="M8.5 12.5l2.5 2.5 4.5-5" />
  </>,
);

/** Plus over minus: assign points. */
export const IconPlusMinus = makeIcon(
  "IconPlusMinus",
  <>
    <path d="M12 4v8M8 8h8M8 18h8" />
  </>,
);

export const IconTrophy = makeIcon(
  "IconTrophy",
  <>
    <path d="M8 4h8v5a4 4 0 0 1-8 0z" />
    <path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M10 17h4" />
  </>,
);

export const IconCalendar = makeIcon(
  "IconCalendar",
  <>
    <rect x="4" y="5" width="16" height="15" rx="2" />
    <path d="M4 10h16M9 3v4M15 3v4" />
  </>,
);

export const IconInfo = makeIcon(
  "IconInfo",
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </>,
);

export const IconQr = makeIcon(
  "IconQr",
  <>
    <rect x="4" y="4" width="6" height="6" rx="1" />
    <rect x="14" y="4" width="6" height="6" rx="1" />
    <rect x="4" y="14" width="6" height="6" rx="1" />
    <path d="M14 14h2v2M20 14v.01M18 18h2v2M14 20h.01M14 17v3M17 17h.01" />
  </>,
);

export const IconCamera = makeIcon(
  "IconCamera",
  <>
    <path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
    <circle cx="12" cy="13" r="3.5" />
  </>,
);

/** Box with lid: past evenings. */
export const IconArchive = makeIcon(
  "IconArchive",
  <>
    <rect x="3" y="4" width="18" height="4" rx="1" />
    <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4" />
  </>,
);

export const IconLogout = makeIcon(
  "IconLogout",
  <>
    <path d="M9 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3" />
    <path d="M16 16l4-4-4-4M20 12H9" />
  </>,
);

export const IconMenu = makeIcon("IconMenu", <path d="M4 7h16M4 12h16M4 17h16" />);

export const IconClose = makeIcon("IconClose", <path d="M6 6l12 12M18 6 6 18" />);

/** Small bus: shuttle. */
export const IconBus = makeIcon(
  "IconBus",
  <>
    <rect x="4" y="4" width="16" height="13" rx="2.5" />
    <path d="M4 11h16M8 17v2.5M16 17v2.5M8 14h.01M16 14h.01" />
  </>,
);

/** Pulse line: server and database load. */
export const IconPulse = makeIcon("IconPulse", <path d="M3 12h4l2.5-6 5 12 2.5-6h4" />);
