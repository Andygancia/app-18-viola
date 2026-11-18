"use client";

import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { NotificationBell, type NotificationItem } from "@/components/guest/NotificationBell";
import { AvatarZoom } from "./AvatarZoom";
import { IconGear } from "./icons";
import { SettingsSheet } from "./SettingsSheet";

/** Guest shell header: logo, avatar and nickname (plus points once missions start), bell, gear. */
export function GuestHeader({
  nickname,
  displayName,
  avatarUrl,
  points,
  notifications,
  isHost,
  passkeyConfigured,
  hasPasskey,
}: {
  /** Null only for a host who never picked one. */
  nickname: string | null;
  displayName: string;
  avatarUrl: string | null;
  /** Null before missions start: the header then shows the name only. */
  points: number | null;
  notifications: NotificationItem[];
  isHost: boolean;
  passkeyConfigured: boolean;
  hasPasskey: boolean;
}) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const name = nickname ?? displayName;

  return (
    <header className="mx-auto flex w-full max-w-sm items-center justify-between gap-3 px-4 pb-2 pt-4">
      <Link href="/home" className="vv-logo shrink-0 text-xl">
        VV18
      </Link>
      <div className="flex min-w-0 items-center gap-2">
        {avatarUrl ? (
          <>
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              aria-label="Ingrandisci foto profilo"
              className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vv-lilac"
            >
              <Avatar url={avatarUrl} name={name} tone="vv" />
            </button>
            <AvatarZoom url={avatarUrl} open={zoomOpen} onClose={() => setZoomOpen(false)} />
          </>
        ) : (
          <Avatar url={avatarUrl} name={name} tone="vv" />
        )}
        <p className="min-w-0 truncate text-[13px] text-vv-text2">
          {points === null ? (
            name
          ) : (
            <>
              <span className="uppercase">{name}</span>
              <span aria-hidden="true"> • </span>
              <span className="font-display font-bold text-vv-lilac">
                <span className="sr-only">, </span>
                {points} PT
              </span>
            </>
          )}
        </p>
        <NotificationBell items={notifications} />
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Impostazioni"
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border text-vv-lilac transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-vv-lilac ${
            settingsOpen ? "border-vv-violet" : "border-[#3a2a4f] hover:border-vv-violet/60"
          }`}
        >
          <IconGear size={17} />
        </button>
      </div>
      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        nickname={nickname}
        displayName={displayName}
        avatarUrl={avatarUrl}
        isHost={isHost}
        passkeyConfigured={passkeyConfigured}
        hasPasskey={hasPasskey}
      />
    </header>
  );
}
