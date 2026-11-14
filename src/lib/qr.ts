import "server-only";
import { headers } from "next/headers";
import QRCode from "qrcode";

/** Origin of the current request (honours proxies such as Vercel). */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() || "http";
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${proto}://${host}`;
}

/** The entry QR: a PNG data URL encoding `${origin}/login`. */
export async function loginQrDataUrl(origin: string): Promise<string> {
  return QRCode.toDataURL(`${origin}/login`, { width: 512 });
}
