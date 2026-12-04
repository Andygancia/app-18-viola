import { Suspense } from "react";
import { connection } from "next/server";
import { PasskeyLoginButton } from "@/components/PasskeyLoginButton";
import { VvBodyTheme } from "@/components/vv/VvBodyTheme";
import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { isPasskeyConfigured } from "@/lib/auth/passkey";
import { LoginForm } from "./login-form";

type SearchParams = Promise<{ disabled?: string | string[]; codice?: string | string[] }>;

async function LoginContent({ searchParams }: { searchParams: SearchParams }) {
  await connection();
  const { disabled, codice } = await searchParams;
  return (
    <>
      {disabled === "1" && (
        <p
          role="alert"
          className="rounded-xl border border-vv-ko/50 bg-vv-ko/10 px-3 py-2 text-sm text-vv-ko"
        >
          {AUTH_MESSAGES.disabled}
        </p>
      )}
      {codice === "cambiato" && (
        <p role="status" className="rounded-xl border border-vv-violet/40 bg-vv-card px-3 py-2 text-sm text-vv-text2">
          Codice cambiato. Accedi con il nuovo codice.
        </p>
      )}
      <PasskeyLoginButton configured={isPasskeyConfigured()} />
      <LoginForm />
    </>
  );
}

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className="vv-theme flex min-h-dvh flex-1 flex-col">
      <VvBodyTheme />
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-10">
        <header className="flex flex-col items-center gap-3 text-center">
          <p className="vv-logo text-5xl">VV18</p>
          <h1 className="vv-label text-xs">ACCESSO AL SISTEMA</h1>
          <p className="text-[15px] text-vv-text2">Identificati per partecipare alla serata.</p>
        </header>
        <Suspense fallback={null}>
          <LoginContent searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
