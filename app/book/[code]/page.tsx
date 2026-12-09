import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BookingStatus } from "@/components/BookingStatus";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { refreshExpired, toPublic } from "@/lib/bookings";
import { getBooking, getSettings } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your booking", robots: { index: false } };

export default async function BookingPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ new?: string }> }) {
  const { code } = await params;
  const { new: isNew } = await searchParams;
  const found = await getBooking(code.toUpperCase());
  if (!found) notFound();
  const [booking] = await refreshExpired([found]);
  return (
    <>
      <SiteHeader />
      <main id="main" className="book-shell">
        <div className="wrap" style={{ maxWidth: 760 }}>
          <BookingStatus initial={toPublic(booking, await getSettings())} isNew={isNew === "1"} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
