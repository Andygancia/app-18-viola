import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist_Mono, Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { InstallGate } from "@/components/install/InstallGate";
import { INSTALL_PROMPT_SCRIPT } from "@/lib/install/prompt";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { SoundUnlock } from "@/components/vv/SoundUnlock";
import { MOTION_SCRIPT } from "@/lib/vv/motion";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  weight: ["500", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["500"],
});

// Host pages keep their previous monospace (font-mono, e.g. PIN columns). Not preloaded:
// only a few host cells use it.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

export const metadata: Metadata = {
  title: "VV18",
  description: "Il sistema della serata VV18",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "VV18",
    statusBarStyle: "black",
  },
};

export const viewport: Viewport = {
  themeColor: "#0B0711",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="it"
      className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable} ${geistMono.variable} h-full antialiased`}
      // MOTION_SCRIPT adds data-motion before React hydrates.
      suppressHydrationWarning
    >
      <head>
        {/* "Animazioni ridotte": applied before the first paint (see globals.css). */}
        <script dangerouslySetInnerHTML={{ __html: MOTION_SCRIPT }} />
        {/* Android install prompt: caught before hydration, adopted by InstallGate. */}
        <script dangerouslySetInnerHTML={{ __html: INSTALL_PROMPT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">{children}
        <ServiceWorkerRegister />
        <SoundUnlock />
        {/* usePathname is dynamic on some routes; the gate renders nothing before mount anyway. */}
        <Suspense fallback={null}>
          <InstallGate />
        </Suspense>
      </body>
    </html>
  );
}
