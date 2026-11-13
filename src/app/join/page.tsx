import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { postLoginPath } from "@/lib/auth/destination";
import { createClient } from "@/lib/supabase/server";
import { JoinForm } from "./join-form";

async function JoinContent({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  const { code } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) redirect(await postLoginPath(supabase));

  const value = Array.isArray(code) ? code[0] : code;
  return (
    <>
      {value ? (
        <JoinForm code={value} />
      ) : (
        <p role="alert" className="text-red-600">
          {AUTH_MESSAGES.invalid_code}
        </p>
      )}
      <p className="text-sm text-zinc-700">
        Hai già un account?{" "}
        <Link href="/login" className="font-medium underline">
          Accedi
        </Link>
      </p>
    </>
  );
}

export default function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-2xl font-bold">Benvenuto alla festa!</h1>
      <Suspense fallback={null}>
        <JoinContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
