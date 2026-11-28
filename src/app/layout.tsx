import type { Metadata, Viewport } from "next";
import {
  Archivo,
  Caveat,
  IBM_Plex_Mono,
  Newsreader,
} from "next/font/google";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-archivo",
  display: "swap",
});

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-newsreader",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-mono",
  display: "swap",
});

const caveat = Caveat({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-caveat",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ZeroEye | Verifiable Civic Witness Ledger for Election Observers",
  description:
    "Offline-first, privacy-preserving election observation dossiers with on-device face blur, zero-knowledge geofence filtering, 160-char SMS anchors, and dual-supervisor review.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#efe9dc",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`light ${archivo.variable} ${newsreader.variable} ${ibmPlexMono.variable} ${caveat.variable}`}
    >
      <body className="antialiased selection:bg-[#f1cf4a] selection:text-[#16241d]">
        <a
          href="#main-workspace"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:border-2 focus:border-[#16241d] focus:bg-[#f1cf4a] focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-[#16241d]"
        >
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
