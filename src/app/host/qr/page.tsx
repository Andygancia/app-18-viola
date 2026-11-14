import { Suspense } from "react";
import { requireHost } from "@/lib/auth/require-host";
import { loginQrDataUrl, requestOrigin } from "@/lib/qr";
import { PrintButton } from "@/components/host/PrintButton";

async function QrPageContent() {
  await requireHost();

  const origin = await requestOrigin();
  const url = `${origin}/login`;
  const dataUrl = await loginQrDataUrl(origin);

  return (
    <div className="flex flex-col items-center gap-4">
      <h1 className="text-2xl font-bold print:hidden">QR di accesso</h1>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={dataUrl} alt={`QR code per ${url}`} width={512} height={512} className="h-auto w-full max-w-md" />
      <p className="break-all text-center text-sm text-zinc-700">{url}</p>
      <PrintButton />
    </div>
  );
}

export default function QrPage() {
  return (
    <Suspense fallback={<p className="text-zinc-600">Caricamento...</p>}>
      <QrPageContent />
    </Suspense>
  );
}
