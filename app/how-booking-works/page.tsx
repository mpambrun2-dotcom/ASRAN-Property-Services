import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { loadAll, publicAvailability } from "@/lib/bookings";
import { BUSINESS } from "@/lib/config";
import { money } from "@/lib/pricing";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "How booking works",
  description: "You book a week and we email you the exact day. See each step, the prices and every email you'll get from us.",
};

export default async function HowBookingWorksPage() {
  const { settings, bookings, locks } = await loadAll();
  const a = publicAvailability(settings, bookings, locks);
  const p = a.prices;
  const regular = money(p.regularResidential);
  const regularLarge = money(p.regularResidential + p.largeYardExtra);

  // Same subjects and timing as lib/email.ts and lib/cron.ts.
  const emails: { title: string; text: string }[] = [
    { title: "Your booking is on hold", text: "Comes right after you book. It has your booking code, the exact amount and where to send it." },
    { title: "Payment received - you're booked!", text: "Comes once we match your e-transfer. It lists the cuts you paid for." },
    {
      title: "Your cut day is set",
      text: "Gives you the exact day. It comes by about 6 PM the evening before, and often sooner. If you book into a week that's already underway, it can come right after your payment, even for the same day.",
    },
    { title: "We're on our way today", text: "Comes around 6 AM on your cut day." },
    { title: "How did we do?", text: "Comes that evening. Tap a star rating and add a comment if you like." },
  ];

  return (
    <>
      <SiteHeader />
      <main id="main">
        <div className="book-top">
          <div className="wrap">
            <div>
              <h1>How booking works</h1>
              <p>You book a week, and we pick the day. We cut homes that are close together on the same day, then email you your exact day once the route is set.</p>
            </div>
          </div>
        </div>

        <section className="section" aria-labelledby="steps-title">
          <div className="wrap">
            <div className="section-head">
              <h2 id="steps-title">Book in three steps</h2>
            </div>
            <ol className="steps-line">
              <li>
                <h3>Choose your week</h3>
                <p>Enter your house number, tap your home on the map and pick an open week. You&apos;ll see your total before you book.</p>
              </li>
              <li>
                <h3>Send your e-transfer</h3>
                <p>
                  Within {a.holdHours} hours, send the exact amount to {a.etransferEmail} from the email you booked with. Put your booking code in the message.
                </p>
              </li>
              <li>
                <h3>Watch your email</h3>
                <p>Once we match your payment, your spot is yours. If it doesn&apos;t arrive in time, the spot opens up for someone else.</p>
              </li>
            </ol>
          </div>
        </section>

        <section className="section sage" aria-labelledby="weeks-title">
          <div className="wrap how-text">
            <h2 id="weeks-title">Prices and open weeks</h2>
            <p>
              <b>Pre-booking, {a.prebook.label}:</b> the first {a.prebook.cap} cuts are {money(p.prebookResidentialFirst)} each, or {money(p.prebookLargeYard)} for a
              large yard. {a.prebook.open ? `${a.prebook.left} spots are left.` : "These weeks are now full."}
            </p>
            <p>
              <b>Rest of the season:</b> once those weeks are full, cuts are {regular} each, or {regularLarge} for a large yard. Weeks open one at a time. When a
              week fills up, the next one opens for booking.
            </p>
            <p>
              <b>Early Booking Draw:</b> the draw is for the first 100 newcomers who book. The draw will be made as soon as the 100 spots are filled. The pre-booking price covers all {a.prebook.cap} spots.
            </p>
            <p>
              Not sure about your yard? <Link href="/#yards">See standard and large yards</Link>
            </p>
          </div>
        </section>

        <section className="section" aria-labelledby="emails-title">
          <div className="wrap how-text">
            <h2 id="emails-title">The emails you&apos;ll get</h2>
            <ol className="email-list">
              {emails.map((e) => (
                <li key={e.title}>
                  <h3>{e.title}</h3>
                  <p>{e.text}</p>
                </li>
              ))}
            </ol>
            <h3>Only when you need them</h3>
            <ul>
              <li>
                <b>Your week is booked:</b> a cut you&apos;ve already paid for is booked into a week. There&apos;s nothing more to pay.
              </li>
              <li>
                <b>Rain delay - new cut day:</b> weather stopped us, and this is your new day.
              </li>
            </ul>
            <p>
              Can&apos;t find an email? Check your junk folder, or <Link href="/book/find">look up your booking</Link>.
            </p>
          </div>
        </section>

        <section className="section sage" aria-labelledby="ready-title">
          <div className="wrap how-text">
            <h2 id="ready-title">Before we arrive</h2>
            <ul>
              <li>Pick up toys, hoses and anything else on the lawn.</li>
              <li>Keep pets inside.</li>
              <li>Unlock any gates we need to get through.</li>
            </ul>
            <h3>If it rains</h3>
            <p>Your cut moves to the next day, weekends included, and we email you the new day. You don&apos;t lose a paid cut because of weather.</p>
            <h3>If you need to change something</h3>
            <p>
              Email <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a> with your booking code. We&apos;ll move your week if there&apos;s room.
            </p>
            <Link className="btn btn-dark" href="/book">
              Choose your week
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
