import type { Metadata } from "next";
import { BookingWizard } from "@/components/BookingWizard";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { loadAll, publicAvailability } from "@/lib/bookings";
import { money } from "@/lib/pricing";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pre-book your 2027 lawn cuts" };

export default async function BookPage() {
  const { settings, bookings, locks } = await loadAll();
  const a = publicAvailability(settings, bookings, locks);
  const p = a.prices;
  return (
    <>
      <SiteHeader />
      <main id="main">
        <div className="book-top">
          <div className="wrap">
            <div>
              <h1>{a.mode === "prebook" ? `Pre-book your ${a.seasonYear} cuts` : `Book your ${a.seasonYear} cuts`}</h1>
              <p>
                {a.mode === "prebook"
                  ? `The first ${a.homeCap} homes pay ${money(p.prebookResidentialFirst * p.prebookResidentialFirstCount)} for their first ${p.prebookResidentialFirstCount} cuts (${money(p.prebookResidentialFirst)} each). Businesses pay ${money(p.regularBusiness)} a cut.`
                  : `Pre-booking is full. Cuts are now ${money(p.regularResidential)} for homes and ${money(p.regularBusiness)} for businesses.`}
              </p>
            </div>
            <span className={`badge ${a.mode !== "prebook" ? "amber" : a.homesLeft > 10 ? "green" : "amber"}`}>
              {a.mode === "prebook" ? `${a.homesLeft} of ${a.homeCap} pre-booking spots left` : a.mode === "waitlist" ? "Booking for week 2 onward" : "Regular season open"}
            </span>
          </div>
        </div>
        <div className="book-shell">
          <div className="wrap">
            {!a.bookingOpen ? (
              <div className="panel">
                <h2>Online booking is paused</h2>
                <p>Email {a.etransferEmail} and we'll book you in directly.</p>
              </div>
            ) : (
              <BookingWizard initial={a} />
            )}
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
