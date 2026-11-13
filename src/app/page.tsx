import { Suspense } from "react";
import { redirect } from "next/navigation";
import { postLoginPath } from "@/lib/auth/destination";
import { createClient } from "@/lib/supabase/server";

async function RootRedirect(): Promise<null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  redirect(await postLoginPath(supabase));
  return null;
}

export default function Root() {
  return (
    <Suspense fallback={null}>
      <RootRedirect />
    </Suspense>
  );
}
