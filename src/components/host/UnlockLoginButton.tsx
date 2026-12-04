"use client";

import { useRouter } from "next/navigation";
import { unlockLogin } from "@/app/host/actions";
import { useSafeTransition } from "@/lib/client/safe-action";

/** "Sblocca accesso": clears the PIN lock of a user, then refreshes the page. */
export function UnlockLoginButton({ userId }: { userId: string }) {
  const router = useRouter();
  const { pending, error, run } = useSafeTransition();
  return (
    <span className="flex flex-col gap-1">
      <button
        type="button"
        className="hv-btn-quiet hv-btn-sm"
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
      {error && (
        <span role="alert" className="text-sm text-vv-ko">
          {error}
        </span>
      )}
    </span>
  );
}
