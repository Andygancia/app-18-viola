import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { TutorialFlow } from "@/components/tutorial/TutorialFlow";
import { VvBodyTheme } from "@/components/vv/VvBodyTheme";
import { isPasskeyConfigured } from "@/lib/auth/passkey";
import { signedAvatarUrls } from "@/lib/profile/signed-avatar";
import { createClient } from "@/lib/supabase/server";
import { loadTutorialData } from "@/lib/tutorial/load";
import { replayTarget, type ReplayProfile } from "@/lib/tutorial/replay";

type Profile = ReplayProfile & { nickname: string | null; avatar_path: string | null };

/** The tutorial replay ("Rivedi tutorial", host "Anteprima tutorial"): an X closes it, nothing is saved. */
async function ReplayContent() {
  await connection();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const passkeysP = Promise.resolve(supabase.from("passkeys").select("id", { count: "exact", head: true }));
  const [{ data }, tutorialData] = await Promise.all([
    supabase
      .from("profiles")
      .select("is_host, role, tutorial_done_at, nickname, avatar_path")
      .eq("id", auth.user.id)
      .maybeSingle(),
    loadTutorialData(supabase),
  ]);
  const profile = data as Profile | null;
  const target = replayTarget(profile);
  if ("redirect" in target) redirect(target.redirect);

  if (target.path === "access") {
    return (
      <TutorialFlow
        path="access"
        mode="replay"
        data={tutorialData}
        profile={null}
        push={{ passkeyConfigured: false, hasPasskey: false }}
        exitHref={target.exitHref}
      />
    );
  }

  const avatarPath = profile?.avatar_path ?? null;
  const [avatarUrl, passkeysRes] = await Promise.all([
    avatarPath
      ? signedAvatarUrls(supabase, [avatarPath]).then((m) => m.get(avatarPath) ?? null)
      : Promise.resolve(null),
    passkeysP,
  ]);
  return (
    <TutorialFlow
      path="guest"
      mode="replay"
      data={tutorialData}
      profile={{ nickname: profile?.nickname ?? null, avatarUrl }}
      push={{ passkeyConfigured: isPasskeyConfigured(), hasPasskey: (passkeysRes.count ?? 0) > 0 }}
      exitHref={target.exitHref}
    />
  );
}

export default function TutorialPage() {
  return (
    <div className="vv-theme flex min-h-dvh flex-1 flex-col">
      <VvBodyTheme />
      <Suspense fallback={<p className="p-4 text-vv-text2">Caricamento...</p>}>
        <ReplayContent />
      </Suspense>
    </div>
  );
}
