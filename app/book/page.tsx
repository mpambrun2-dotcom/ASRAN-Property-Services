import type { Metadata } from "next";
import { BookingWizard } from "@/components/BookingWizard";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { loadAll, publicAvailability } from "@/lib/bookings";
import { money } from "@/lib/pricing";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pre-book your 2027 lawn cuts" };

export default async function BookPage() {
  const { settings, bookings } = await loadAll();
  const a = publicAvailability(settings, bookings);
  return (
    <>
      <SiteHeader />
      <main id="main" className="book-shell">
        <div className="wrap">
          <div className="book-head">
            <div>
              <p className="kicker">{a.phase === "prebook" ? `${a.seasonYear} pre-booking` : `${a.seasonYear} season booking`}</p>
              <h1 style={{ fontSize: "clamp(2rem, 4vw, 2.8rem)" }}>Book your lawn cuts</h1>
              <p className="lead" style={{ marginBottom: 0 }}>
                {a.phase === "prebook"
                  ? `Homes: first ${a.prices.prebookResidentialFirstCount} cuts ${money(a.prices.prebookResidentialFirst)} each, then ${money(a.prices.prebookResidentialAfter)}. Businesses: ${money(a.prices.prebookBusiness)} per cut.`
                  : `Homes ${money(a.prices.regularResidential)} per cut · Businesses ${money(a.prices.regularBusiness)} per cut.`}
              </p>
            </div>
            <span className={`badge ${a.homesLeft > 10 ? "green" : a.homesLeft > 0 ? "amber" : "red"}`}>
              {a.homesLeft > 0 ? `${a.homesLeft} of ${a.homeCap} home spots left` : "Season full · waitlist open"}
            </span>
          </div>
          {!a.bookingOpen ? (
            <div className="panel">
              <h2>Online booking is paused</h2>
              <p>Please email {a.etransferEmail} and we'll help you directly.</p>
            </div>
          ) : (
            <BookingWizard initial={a} />
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
