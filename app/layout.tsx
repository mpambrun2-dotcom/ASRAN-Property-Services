import type { Metadata, Viewport } from "next";
import "@fontsource/marcellus/400.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "./globals.css";
import { InstallPrompt } from "@/components/InstallPrompt";
import { Tracker } from "@/components/Tracker";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://asranlawn.com"),
  title: { default: "ASRAN Property Services | Pre-book your 2027 lawn season", template: "%s | ASRAN Property Services" },
  description:
    "Indigenous-owned lawn care for Onion Lake Cree Nation. Pre-book your cut for the first two weeks of May 2027 from $40.",
  openGraph: {
    title: "ASRAN Property Services - Pre-book your 2027 lawn season",
    description: "Weekly lawn cuts for Onion Lake Cree Nation. Pre-book for the first two weeks of May 2027 from $40.",
    images: ["/community.jpg"],
    type: "website",
  },
  manifest: "/site.webmanifest",
  appleWebApp: { capable: true, title: "ASRAN", statusBarStyle: "black-translucent" },
  icons: { apple: "/app-icon-192.png" },
};

export const viewport: Viewport = { themeColor: "#07170d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-CA">
      <body>
        {children}
        <InstallPrompt />
        <Tracker />
      </body>
    </html>
  );
}
