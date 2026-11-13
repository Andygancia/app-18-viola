import { Suspense } from "react";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { requireHost } from "@/lib/auth/require-host";
import { PrintButton } from "@/components/host/PrintButton";

async function QrPageContent() {
  const { supabase } = await requireHost();
  const { data } = await supabase
    .from("event_settings")
    .select("join_code")
    .eq("id", 1)
    .maybeSingle();
  if (!data) return <p role="alert" className="text-red-600">Impostazioni non trovate.</p>;

  const h = await headers();
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() || "http";
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const url = `${proto}://${host}/join?code=${encodeURIComponent(data.join_code)}`;
  const dataUrl = await QRCode.toDataURL(url, { width: 512 });

  return (
    <div className="flex flex-col items-center gap-4">
      <h1 className="text-2xl font-bold print:hidden">QR di registrazione</h1>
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
