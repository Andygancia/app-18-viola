import { PasskeyLoginButton } from "@/components/PasskeyLoginButton";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-2xl font-bold">Accedi</h1>
      <PasskeyLoginButton />
      <LoginForm />
    </main>
  );
}
