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
              <h1>{a.phase === "prebook" ? `Pre-book your ${a.seasonYear} cuts` : `Book your ${a.seasonYear} cuts`}</h1>
              <p>
                {a.phase === "prebook"
                  ? `Homes pay ${money(p.prebookResidentialFirst)} a cut for the first ${p.prebookResidentialFirstCount} cuts, then ${money(p.prebookResidentialAfter)}. Businesses pay ${money(p.prebookBusiness)} a cut.`
                  : `Homes ${money(p.regularResidential)} a cut. Businesses ${money(p.regularBusiness)} a cut.`}
              </p>
            </div>
            <span className={`badge ${a.homesLeft > 10 ? "green" : a.homesLeft > 0 ? "amber" : "red"}`}>
              {a.homesLeft > 0 ? `${a.homesLeft} of ${a.homeCap} home spots left` : "Season full, waitlist open"}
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
