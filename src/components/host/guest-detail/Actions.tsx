"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  awardBonus,
  deleteProof,
  moveGuestToGroup,
  reviewSubmission,
  reviewMalus,
  revokeBonus,
  setBackBoardedByHost,
  setCheckedIn,
  setGuestShuttle,
  unlockLogin,
} from "@/app/host/actions";
import { GuestActions, type GuestRowData } from "@/components/host/GuestAdmin";
import { ToggleButton } from "@/components/host/ToggleButton";
import { useSafeTransition } from "@/lib/client/safe-action";

const field = "hv-input";
const btn = "hv-btn-quiet hv-btn-sm";

function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="text-sm text-vv-ko">
      {error}
    </p>
  ) : null;
}

function UnlockLogin({ userId, blocked }: { userId: string; blocked: boolean }) {
  const router = useRouter();
  const { pending, error, run } = useSafeTransition();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-vv-ko">
        {blocked ? "Accesso bloccato" : "Accesso bloccato per qualche minuto"}
      </p>
      <div>
        <button
          type="button"
          className={btn}
          disabled={pending}
          onClick={() =>
            run(async () => {
              await unlockLogin(userId);
              router.refresh();
            })
          }
        >
          Sblocca accesso
        </button>
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

export function ProfileActions({
  guest,
  checkedIn,
  loginLock,
}: {
  guest: GuestRowData;
  checkedIn: boolean;
  loginLock: "open" | "locked" | "blocked";
}) {
  const router = useRouter();
  return (
    <div className="flex flex-col gap-3">
      {loginLock !== "open" && <UnlockLogin userId={guest.id} blocked={loginLock === "blocked"} />}
      <ToggleButton on={checkedIn} labelOn="Presente" labelOff="Assente" action={setCheckedIn.bind(null, guest.id)} />
      <GuestActions guest={guest} onDeleted={() => router.replace("/host/guests")} />
    </div>
  );
}

export function BonusForm({ userId }: { userId: string }) {
  const [points, setPoints] = useState("10");
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const { pending, error, run } = useSafeTransition();

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    run(async () => {
      const res = await awardBonus([userId], Number(points));
      setIsError(!!res.error);
      setMessage(res.error ?? "Bonus assegnato.");
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2">
      <h3 className="hv-label">Dai bonus</h3>
      <div className="flex items-center gap-2">
        <input
          type="number"
          min={1}
          max={1000}
          step={1}
          required
          value={points}
          onChange={(e) => setPoints(e.target.value)}
          aria-label="Punti"
          className={`${field} w-28`}
        />
        <button type="submit" disabled={pending} className="hv-btn">
          Assegna
        </button>
      </div>
      {message && (
        <p role={isError ? "alert" : "status"} className={`text-sm ${isError ? "text-vv-ko" : "text-vv-ok"}`}>
          {message}
        </p>
      )}
      <ErrorLine error={error} />
    </form>
  );
}

export function RevokeBonusButton({ id }: { id: number }) {
  const { pending, error, run } = useSafeTransition();
  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        className={btn}
        disabled={pending}
        onClick={() => {
          if (window.confirm("Annullare questo bonus?")) run(() => revokeBonus(id));
        }}
      >
        Annulla
      </button>
      <ErrorLine error={error} />
    </span>
  );
}

/** Active malus: Annulla. Contested malus: Approva / Respingi contestazione. */
export function MalusReviewButtons({ id, status }: { id: number; status: "active" | "contested" }) {
  const [message, setMessage] = useState<string | null>(null);
  const { pending, error, run } = useSafeTransition();
  function decide(decision: "annul" | "confirm", question: string) {
    if (!window.confirm(question)) return;
    setMessage(null);
    run(async () => {
      const res = await reviewMalus(id, decision);
      if (res.error) setMessage(res.error);
    });
  }
  return (
    <span className="flex flex-col items-end gap-1">
      <span className="flex gap-2">
        <button
          type="button"
          className={btn}
          disabled={pending}
          onClick={() =>
            decide(
              "annul",
              status === "contested"
                ? "Approvare la contestazione? Il malus verrà annullato."
                : "Annullare questo malus?",
            )
          }
        >
          {status === "contested" ? "Approva contestazione" : "Annulla"}
        </button>
        {status === "contested" && (
          <button
            type="button"
            className={btn}
            disabled={pending}
            onClick={() =>
              decide(
                "confirm",
                "Respingere la contestazione? Il malus resta e chi ha contestato riceve una penalità.",
              )
            }
          >
            Respingi contestazione
          </button>
        )}
      </span>
      {message && (
        <span role="alert" className="text-sm text-vv-ko">
          {message}
        </span>
      )}
      <ErrorLine error={error} />
    </span>
  );
}

export function MoveTeam({ userId, groups }: { userId: string; groups: { id: number; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [groupId, setGroupId] = useState(String(groups[0]?.id ?? ""));
  const [message, setMessage] = useState<string | null>(null);
  const { pending, error, run } = useSafeTransition();

  if (!open) {
    return (
      <button type="button" className={btn} onClick={() => {
          setGroupId(String(groups[0]?.id ?? ""));
          setOpen(true);
        }}>
        Sposta in un&apos;altra squadra
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <select value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label="Squadra" className={`${field} w-auto`}>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={btn}
          disabled={pending}
          onClick={() => {
            setMessage(null);
            run(async () => {
              const res = await moveGuestToGroup(userId, Number(groupId));
              if (res.error) setMessage(res.error);
              else setOpen(false);
            });
          }}
        >
          Sposta
        </button>
        <button type="button" className={btn} disabled={pending} onClick={() => setOpen(false)}>
          Annulla
        </button>
      </div>
      <ErrorLine error={message ?? error} />
    </div>
  );
}

export function PhotoActions({ id, status }: { id: string; status: "pending" | "approved" | "rejected" }) {
  const router = useRouter();
  const { pending, error, run } = useSafeTransition();
  const [gone, setGone] = useState(false);
  if (gone) return null;
  const sm = "hv-btn-sm";
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-1">
        {status !== "approved" && (
          <button type="button" disabled={pending} onClick={() => run(() => reviewSubmission(id, "approved"))} className={`${sm} hv-btn-ok`}>
            Approva
          </button>
        )}
        {status !== "rejected" && (
          <button type="button" disabled={pending} onClick={() => run(() => reviewSubmission(id, "rejected"))} className={`${sm} hv-btn-danger`}>
            Rifiuta
          </button>
        )}
        <button
          type="button"
          disabled={pending}
          className={`${sm} hv-btn-quiet`}
          onClick={() => {
            if (!window.confirm("Eliminare questa foto?\n\nLa missione torna da fare e i suoi punti vengono tolti. La foto viene cancellata definitivamente.")) return;
            run(async () => {
              await deleteProof(id);
              setGone(true);
              router.refresh();
            });
          }}
        >
          Elimina foto
        </button>
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

export function ShuttleActions({
  userId,
  label,
  out,
  back,
  boarded,
  canBoard,
}: {
  userId: string;
  label: string;
  out: boolean;
  back: boolean;
  boarded: boolean;
  canBoard: boolean;
}) {
  const { pending, error, run } = useSafeTransition();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" className="hv-check" aria-label={`Andata ${label}`} checked={out} disabled={pending} onChange={(e) => run(() => setGuestShuttle(userId, { out: e.target.checked }))} />
          Andata
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="hv-check" aria-label={`Ritorno ${label}`} checked={back} disabled={pending} onChange={(e) => run(() => setGuestShuttle(userId, { back: e.target.checked }))} />
          Ritorno
        </label>
        {canBoard && (
          <button type="button" className={btn} disabled={pending} onClick={() => run(() => setBackBoardedByHost(userId, !boarded))}>
            {boarded ? "Annulla salito" : "Segna salito"}
          </button>
        )}
      </div>
      <ErrorLine error={error} />
    </div>
  );
}
