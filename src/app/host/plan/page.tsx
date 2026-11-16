import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";
import { loadPlanCore } from "@/lib/plan/manage";
import { createAdminClient } from "@/lib/supabase/admin";
import { PlanAdmin } from "@/components/host/PlanAdmin";

async function PlanContent() {
  await requireHost();
  const plan = await loadPlanCore(createAdminClient());
  return (
    <>
      <h1 className="text-2xl font-bold">Piano della serata</h1>
      <PlanAdmin plan={plan} />
    </>
  );
}

export default function PlanPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <PlanContent />
    </Suspense>
  );
}
