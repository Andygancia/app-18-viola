import { Suspense } from "react";
import { connection } from "next/server";
import { PasskeyLoginButton } from "@/components/PasskeyLoginButton";
import { isPasskeyConfigured } from "@/lib/auth/passkey";
import { LoginForm } from "./login-form";

async function LoginContent() {
  await connection();
  return (
    <>
      <PasskeyLoginButton configured={isPasskeyConfigured()} />
      <LoginForm />
    </>
  );
}

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-2xl font-bold">Accedi</h1>
      <Suspense fallback={null}>
        <LoginContent />
      </Suspense>
    </main>
  );
}
