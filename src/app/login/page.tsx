import { Suspense } from "react";
import { connection } from "next/server";
import { PasskeyLoginButton } from "@/components/PasskeyLoginButton";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { isPasskeyConfigured } from "@/lib/auth/passkey";
import { LoginForm } from "./login-form";

type SearchParams = Promise<{ disabled?: string | string[] }>;

async function LoginContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const { disabled } = await searchParams;
  return (
    <>
      {disabled === "1" && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {AUTH_MESSAGES.disabled}
        </p>
      )}
      <PasskeyLoginButton configured={isPasskeyConfigured()} />
      <LoginForm />
    </>
  );
}

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-2xl font-bold">Accedi</h1>
      <Suspense fallback={null}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
