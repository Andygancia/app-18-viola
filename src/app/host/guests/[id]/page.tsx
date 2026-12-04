import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";
import { createAdminClient } from "@/lib/supabase/admin";
import { ReviewButtons } from "@/components/host/ReviewButtons";
import { loadGuestDetail, missionReviewAction } from "@/lib/guests/detail";
import {
  MissionsSection,
  PhotosSection,
  PointsSection,
  ProfileSection,
  ShuttleSection,
  SongsSection,
  TeamSection,
} from "@/components/host/guest-detail/Sections";
import {
  BonusForm,
  MalusReviewButtons,
  MoveTeam,
  PhotoActions,
  ProfileActions,
  RevokeBonusButton,
  ShuttleActions,
} from "@/components/host/guest-detail/Actions";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function GuestDetailContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireHost();
  if (!UUID_RE.test(id)) notFound();
  const detail = await loadGuestDetail(createAdminClient(), supabase, id);
  if (!detail) notFound();
  const now = new Date();
  const otherGroups = detail.groups.filter((g) => g.id !== detail.team?.id);
  return (
    <>
      <Link href="/host/guests" className="hv-link text-sm">
        ← Invitati
      </Link>
      <ProfileSection
        d={detail}
        actions={
          <ProfileActions
            checkedIn={detail.checkedInAt !== null}
            loginLock={detail.loginLock}
            guest={{
              id: detail.id,
              displayName: detail.displayName,
              pin: detail.pin ?? "",
              isHost: false,
              hasNickname: !!detail.nickname,
              hasAvatar: !!detail.avatarUrl,
              disabled: detail.disabled,
            }}
          />
        }
      />
      <PointsSection
        d={detail}
        actions={<BonusForm userId={detail.id} />}
        renderBonusActions={(b) => <RevokeBonusButton id={b.id} />}
        renderMalusActions={(m) =>
          m.status === "active" || m.status === "contested" ? <MalusReviewButtons id={m.id} status={m.status} /> : null
        }
      />
      <TeamSection
        d={detail}
        actions={otherGroups.length > 0 && !detail.disabled && detail.phase === "arrival" ? <MoveTeam userId={detail.id} groups={otherGroups} /> : undefined}
      />
      <MissionsSection
        d={detail}
        now={now}
        renderActions={(m) => {
          const sid = detail.pendingSubmissionByAssignment[m.assignmentId];
          const action = missionReviewAction(m, sid);
          if (action === "duel_vote") {
            return (
              <Link href="/host/review" className="hv-link text-xs">
                Pareggio: decidi in Revisione
              </Link>
            );
          }
          return action === "review" && sid ? <ReviewButtons id={sid} current="pending" /> : null;
        }}
      />
      <PhotosSection d={detail} renderActions={(p) => <PhotoActions id={p.submissionId} status={p.status} />} />
      <ShuttleSection
        d={detail}
        actions={
          <ShuttleActions
            userId={detail.id}
            label={detail.label}
            out={detail.shuttle.out}
            back={detail.shuttle.back}
            boarded={detail.shuttle.boarded}
            canBoard={detail.shuttle.trip === "back" && detail.shuttle.back}
          />
        }
      />
      <SongsSection d={detail} />
    </>
  );
}

export default function GuestDetailPage({ params }: PageProps<"/host/guests/[id]">) {
  return (
    <Suspense fallback={<p className="text-vv-text2">Caricamento...</p>}>
      <GuestDetailContent params={params} />
    </Suspense>
  );
}
