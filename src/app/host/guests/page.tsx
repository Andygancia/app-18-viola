import { Suspense } from "react";
import { loginLockStates } from "@/lib/auth/unlock";
import { requireHost } from "@/lib/auth/require-host";
import { createAdminClient } from "@/lib/supabase/admin";
import { generatePin } from "@/lib/auth/name";
import { secureRng } from "@/lib/guests/manage";
import { ToggleButton } from "@/components/host/ToggleButton";
import { setCheckedIn } from "../actions";
import { guestLabel } from "@/lib/profile/label";
import { loadShuttleCore } from "@/lib/access/shuttle";
import { ShuttleAdmin } from "@/components/host/ShuttleAdmin";
import Link from "next/link";
import { UnlockLoginButton } from "@/components/host/UnlockLoginButton";
import { ClickableRow } from "@/components/host/ClickableRow";
import { AddGuestButton, DisabledBadge, GuestActions } from "@/components/host/GuestAdmin";

const fmt = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Rome",
});

function Row({ id, children }: { id: string | null; children: React.ReactNode }) {
  const cls = "align-top";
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
    // login_name is hidden from the session client: read it with the admin client (host already verified).
    createAdminClient()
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
  const lockStates = await loginLockStates(
    createAdminClient(),
    all.filter((g) => !g.is_host).map((g) => g.login_name),
  );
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
      <h1 className="hv-page-title">Invitati ({guests.filter((g) => !g.is_host).length})</h1>
      <ShuttleAdmin mode={shuttle.mode} returnAt={shuttle.returnAt} trip={shuttle.trip} guests={shuttleGuests} />
      <div className="hv-card overflow-x-auto">
        <table className="hv-table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>PIN</th>
              <th>Arrivato alle</th>
              <th>Presenza</th>
              <th>Regole</th>
              <th>Punti</th>
              <th>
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
                <td>
                  {g.is_host ? (
                    guestLabel(g.display_name, g.nickname)
                  ) : (
                    <Link href={`/host/guests/${g.id}`} className="hv-link">
                      {guestLabel(g.display_name, g.nickname)}
                    </Link>
                  )}
                  {g.is_host && (
                    <span className="hv-badge hv-badge-accent ml-2">host</span>
                  )}
                  {!g.is_host && g.disabled_at && <DisabledBadge />}
                  {!g.is_host && (lockStates.get(g.login_name) ?? "open") !== "open" && (
                    <span className="hv-badge hv-badge-ko ml-2">Bloccato</span>
                  )}
                </td>
                <td className="font-mono">{pins.get(g.id) ?? "—"}</td>
                <td>
                  {g.checked_in_at ? fmt.format(new Date(g.checked_in_at)) : "—"}
                </td>
                <td>
                  <ToggleButton
                    on={!!g.checked_in_at}
                    labelOn="Presente"
                    labelOff="Assente"
                    action={setCheckedIn.bind(null, g.id)}
                  />
                </td>
                <td>
                  <span className={`hv-badge ${g.rules_accepted_at ? "hv-badge-ok" : "hv-badge-muted"}`}>
                    {g.rules_accepted_at ? "Lette" : "No"}
                  </span>
                </td>
                <td>{g.is_host ? "—" : (points.get(g.id) ?? 0)}</td>
                <td>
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
      <h2 className="hv-section-title">Accessi ({accessUsers.length})</h2>
      <div className="hv-card overflow-x-auto">
        <table className="hv-table">
          <thead>
            <tr>
              <th>Nome</th>
              <th>PIN</th>
              <th>
                <div className="flex items-center justify-between gap-2">
                  Azioni
                  <AddGuestButton role="access" initialPin={initialPin} />
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {accessUsers.length === 0 && (
              <tr>
                <td colSpan={3} className="text-vv-text2">
                  Nessun accesso
                </td>
              </tr>
            )}
            {accessUsers.map((g) => (
              <tr key={g.id} className="align-top">
                <td>
                  {g.display_name}
                  {g.disabled_at && <DisabledBadge />}
                  {(lockStates.get(g.login_name) ?? "open") !== "open" && (
                    <span className="hv-badge hv-badge-ko ml-2">Bloccato</span>
                  )}
                </td>
                <td className="font-mono">{pins.get(g.id) ?? "—"}</td>
                <td>
                  {(lockStates.get(g.login_name) ?? "open") !== "open" && (
                    <div className="mb-2">
                      <UnlockLoginButton userId={g.id} />
                    </div>
                  )}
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
    <Suspense fallback={<p className="text-vv-text2">Caricamento...</p>}>
      <GuestsPageContent />
    </Suspense>
  );
}
