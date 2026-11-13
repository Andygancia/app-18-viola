import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

async function RootRedirect(): Promise<null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  redirect(user ? "/home" : "/login");
  return null;
}

export default function Root() {
  return (
    <Suspense fallback={null}>
      <RootRedirect />
    </Suspense>
  );
}
