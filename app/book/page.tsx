import type { Metadata } from "next";
import { BookingWizard } from "@/components/BookingWizard";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { loadAll, publicAvailability } from "@/lib/bookings";
import { money } from "@/lib/pricing";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Book your 2027 lawn cuts" };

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
              <h1>{a.prebook.open ? `Pre-book your ${a.seasonYear} cuts` : `Book your ${a.seasonYear} cuts`}</h1>
              <p>
                {a.prebook.open
                  ? `The first ${a.prebook.cap} cuts, ${a.prebook.label}, are ${money(p.prebookResidentialFirst)} each, or ${money(p.prebookLargeYard)} for a large yard.`
                  : `Cuts are now ${money(p.regularResidential)} each, ${money(p.regularResidential + p.largeYardExtra)} for a large yard and ${money(p.regularBusiness)} for businesses.`}
              </p>
            </div>
            <span className={`badge ${a.prebook.open ? (a.prebook.left > 20 ? "green" : "amber") : "blue"}`}>
              {a.prebook.open ? `${a.prebook.left} of ${a.prebook.cap} pre-booking spots left` : "Regular season open"}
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
