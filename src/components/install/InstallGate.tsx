"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  detectPlatform,
  markSkipped,
  markStaffPending,
  readFlags,
  shouldShowGate,
  type InstallPlatform,
} from "@/lib/install/gate";
import {
  getDeferredPrompt,
  installPromptListener,
  isInstalled,
  promptInstall,
  subscribeInstall,
} from "@/lib/install/prompt";
import { InstallGuideScreen } from "./InstallGuideScreen";

// As early as possible: Chrome may fire beforeinstallprompt right after load.
installPromptListener();

const PLATFORMS: readonly InstallPlatform[] = [
  "ios-safari",
  "ios-chrome",
  "ios-other",
  "android-chrome",
  "android-other",
  "desktop",
];

/** Dev only: `?install-platform=ios-safari` forces a variant for local checks. */
function devPlatformOverride(): InstallPlatform | null {
  if (process.env.NODE_ENV === "production") return null;
  const v = new URLSearchParams(window.location.search).get("install-platform");
  return PLATFORMS.find((p) => p === v) ?? null;
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

type Device = { platform: InstallPlatform; standalone: boolean };

const hasPrompt = () => getDeferredPrompt() !== null;
const serverFalse = () => false;

/**
 * Blocks the app with the "Aggiungi VV18 alla Home" guide on phones that opened it in the
 * browser. Decides only in the browser (renders nothing before mount). The exits are kept
 * in memory too, so they work for this page session even where storage is blocked.
 */
export function InstallGate() {
  const pathname = usePathname();
  const router = useRouter();
  const [device, setDevice] = useState<Device | null>(null);
  const [skipped, setSkipped] = useState(false);
  const [staffPending, setStaffPending] = useState(false);
  const canPrompt = useSyncExternalStore(subscribeInstall, hasPrompt, serverFalse);
  const installed = useSyncExternalStore(subscribeInstall, isInstalled, serverFalse);

  useEffect(() => {
    // Detected once (the dev override survives client navigation).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the device is only known after mount
    setDevice({
      platform: devPlatformOverride() ?? detectPlatform(navigator.userAgent, navigator.maxTouchPoints),
      standalone: isStandalone(),
    });
  }, []);

  // Read on every render after mount: /accesso and /host write the staff exemption, and a
  // stale copy would flash the guide on the next page.
  const flags = device ? readFlags() : null;
  const d = device;
  const show =
    d !== null &&
    flags !== null &&
    shouldShowGate({
      platform: d.platform,
      standalone: d.standalone,
      pathname,
      skipped: skipped || flags.skipped,
      exempt: flags.exempt,
      staffPending: staffPending || flags.staffPending,
    });

  useEffect(() => {
    if (!show) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [show]);

  if (!show || d.platform === "desktop") return null;

  return (
    // Above the tutorial (z-40) and the full-screen overlays (z-[100]).
    <div className="fixed inset-0 z-[110]">
      <InstallGuideScreen
        platform={d.platform}
        canPrompt={canPrompt}
        onInstall={promptInstall}
        installed={installed}
        onSkip={() => {
          markSkipped();
          setSkipped(true);
        }}
        onStaff={() => {
          markStaffPending();
          setStaffPending(true);
          // The staff pass only holds on the login page.
          if (pathname !== "/login") router.push("/login");
        }}
      />
    </div>
  );
}
