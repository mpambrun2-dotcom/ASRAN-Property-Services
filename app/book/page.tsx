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
  const a = publicAvailability(settings, bookings, locks, { weeks: true });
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
                  ? `The first ${a.homeCap} homes get 2 cuts for ${money(p.prebookResidentialFirst * 2)}: the opening week (${a.prebook.label}) plus one prepaid cut.`
                  : `Cuts are now ${money(p.regularResidential)} each for homes and ${money(p.regularBusiness)} for businesses.`}
              </p>
            </div>
            <span className={`badge ${a.prebook.open ? (a.homesLeft > 10 ? "green" : "amber") : "blue"}`}>
              {a.prebook.open ? `${a.homesLeft} of ${a.homeCap} pre-booking spots left` : a.regularOpen ? "Regular season open" : "Pre-booking full - booking from week 2"}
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
