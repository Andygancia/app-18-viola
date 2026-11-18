import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";
import { generatePin } from "@/lib/auth/name";
import { secureRng } from "@/lib/guests/manage";
import { ToggleButton } from "@/components/host/ToggleButton";
import { setCheckedIn } from "../actions";
import { guestLabel } from "@/lib/profile/label";
import { loadShuttleCore } from "@/lib/access/shuttle";
import { ShuttleAdmin } from "@/components/host/ShuttleAdmin";
import Link from "next/link";
import { ClickableRow } from "@/components/host/ClickableRow";
import { AddGuestButton, DisabledBadge, GuestActions } from "@/components/host/GuestAdmin";

const fmt = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Rome",
});

function Row({ id, children }: { id: string | null; children: React.ReactNode }) {
  const cls = "border-t border-zinc-200 align-top";
  return id ? (
    <ClickableRow href={`/host/guests/${id}`} className={cls}>
      {children}
    </ClickableRow>
  ) : (
    <tr className={cls}>{children}</tr>
  );
}

async function GuestsPageContent() {
  const { supabase } = await requireHost();
  const [{ data }, { data: pinRows }, { data: board }, shuttle] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, nickname, avatar_path, login_name, checked_in_at, rules_accepted_at, is_host, role, disabled_at")
      .order("login_name"),
    supabase.from("guest_pins").select("user_id, pin"),
    supabase.rpc("leaderboard"),
    loadShuttleCore(supabase),
  ]);
  const shuttleGuests = shuttle.rows
    .map((r) => ({
      id: r.id,
      label: guestLabel(r.display_name, r.nickname),
      out: r.shuttle_out,
      back: r.shuttle_back,
      boarded: r.back_boarded_at !== null,
      present: r.checked_in_at !== null,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, "it"));
  const all = data ?? [];
  // Access users only show the entry QR: no check-in, points or moderation.
  const guests = all.filter((g) => g.is_host || g.role !== "access");
  const accessUsers = all.filter((g) => !g.is_host && g.role === "access");
  const pins = new Map<string, string>((pinRows ?? []).map((r) => [r.user_id, r.pin]));
  const points = new Map<string, number>(
    ((board ?? []) as { user_id: string; points: number }[]).map((r) => [r.user_id, r.points]),
  );
  let initialPin = "";
  try {
    initialPin = generatePin(new Set(pins.values()), secureRng);
  } catch {
    initialPin = "";
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Invitati ({guests.filter((g) => !g.is_host).length})</h1>
      <ShuttleAdmin mode={shuttle.mode} returnAt={shuttle.returnAt} trip={shuttle.trip} guests={shuttleGuests} />
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm text-zinc-900">
          <thead className="bg-zinc-100 text-zinc-700">
            <tr>
              <th className="p-2">Nome</th>
              <th className="p-2">PIN</th>
              <th className="p-2">Arrivato alle</th>
              <th className="p-2">Presenza</th>
              <th className="p-2">Regole</th>
              <th className="p-2">Punti</th>
              <th className="p-2">
                <div className="flex items-center justify-between gap-2">
                  Azioni
                  <AddGuestButton role="guest" initialPin={initialPin} />
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {guests.map((g) => (
              <Row key={g.id} id={g.is_host ? null : g.id}>
                <td className="p-2">
                  {g.is_host ? (
                    guestLabel(g.display_name, g.nickname)
                  ) : (
                    <Link href={`/host/guests/${g.id}`} className="underline">
                      {guestLabel(g.display_name, g.nickname)}
                    </Link>
                  )}
                  {g.is_host && (
                    <span className="ml-2 rounded bg-zinc-200 px-1.5 py-0.5 text-xs">host</span>
                  )}
                  {!g.is_host && g.disabled_at && <DisabledBadge />}
                </td>
                <td className="p-2 font-mono">{pins.get(g.id) ?? "—"}</td>
                <td className="p-2">
                  {g.checked_in_at ? fmt.format(new Date(g.checked_in_at)) : "—"}
                </td>
                <td className="p-2">
                  <ToggleButton
                    on={!!g.checked_in_at}
                    labelOn="Presente"
                    labelOff="Assente"
                    action={setCheckedIn.bind(null, g.id)}
                  />
                </td>
                <td className="p-2">{g.rules_accepted_at ? "Lette" : "No"}</td>
                <td className="p-2">{g.is_host ? "—" : (points.get(g.id) ?? 0)}</td>
                <td className="p-2">
                  <GuestActions
                    guest={{
                      id: g.id,
                      displayName: g.display_name,
                      hasNickname: !!g.nickname,
                      hasAvatar: !!g.avatar_path,
                      pin: pins.get(g.id) ?? "",
                      isHost: g.is_host,
                      disabled: !g.is_host && !!g.disabled_at,
                    }}
                  />
                </td>
              </Row>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="text-xl font-bold">Accessi ({accessUsers.length})</h2>
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm text-zinc-900">
          <thead className="bg-zinc-100 text-zinc-700">
            <tr>
              <th className="p-2">Nome</th>
              <th className="p-2">PIN</th>
              <th className="p-2">
                <div className="flex items-center justify-between gap-2">
                  Azioni
                  <AddGuestButton role="access" initialPin={initialPin} />
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {accessUsers.length === 0 && (
              <tr className="border-t border-zinc-200">
                <td colSpan={3} className="p-2 text-zinc-600">
                  Nessun accesso
                </td>
              </tr>
            )}
            {accessUsers.map((g) => (
              <tr key={g.id} className="border-t border-zinc-200 align-top">
                <td className="p-2">
                  {g.display_name}
                  {g.disabled_at && <DisabledBadge />}
                </td>
                <td className="p-2 font-mono">{pins.get(g.id) ?? "—"}</td>
                <td className="p-2">
                  <GuestActions
                    guest={{
                      id: g.id,
                      displayName: g.display_name,
                      hasNickname: false,
                      hasAvatar: false,
                      pin: pins.get(g.id) ?? "",
                      isHost: false,
                      disabled: !!g.disabled_at,
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function GuestsPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <GuestsPageContent />
    </Suspense>
  );
}
