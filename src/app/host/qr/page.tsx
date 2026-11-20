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
    <div className="flex flex-col items-center gap-4 print:bg-white print:text-black">
      <h1 className="hv-page-title print:hidden">QR di accesso</h1>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={dataUrl} alt={`QR code per ${url}`} width={512} height={512} className="hv-qr print:p-0" />
      <p className="break-all text-center text-sm text-vv-text2 print:text-black">{url}</p>
      <PrintButton />
    </div>
  );
}

export default function QrPage() {
  return (
    <Suspense fallback={<p className="text-vv-text2">Caricamento...</p>}>
      <QrPageContent />
    </Suspense>
  );
}
