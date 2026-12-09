import type { Metadata, Viewport } from "next";
import "@fontsource/marcellus/400.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://asranlawn.com"),
  title: { default: "ASRAN Property Services | Pre-book your 2027 lawn season", template: "%s | ASRAN Property Services" },
  description:
    "Indigenous-owned lawn care for Onion Lake Cree Nation. Pre-book your 2027 weekly cuts now. Homes get their first 2 cuts for $40 each before opening day.",
  openGraph: {
    title: "ASRAN Property Services - Pre-book your 2027 lawn season",
    description: "Weekly lawn cuts for Onion Lake Cree Nation. First 2 cuts $40 each when you pre-book before opening day.",
    images: ["/community.jpg"],
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#07170d" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-CA">
      <body>{children}</body>
    </html>
  );
}
