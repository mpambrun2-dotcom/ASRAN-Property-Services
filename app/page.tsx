import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { loadAll, publicAvailability } from "@/lib/bookings";
import { BUSINESS } from "@/lib/config";
import { money, prettyDate } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { settings, bookings } = await loadAll();
  const a = publicAvailability(settings, bookings);
  const p = a.prices;
  const prebook = a.phase === "prebook";
  const pct = Math.min(100, Math.round((a.homesBooked / a.homeCap) * 100));
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const ops = [...a.operatingDays].sort();
  const serviceDays =
    ops.length && ops.every((d, i) => i === 0 || d === ops[i - 1] + 1) && ops.length > 2
      ? `${dayNames[ops[0]]} to ${dayNames[ops[ops.length - 1]]}`
      : ops.map((d) => dayNames[d]).join(", ");
  const openingText = a.openingDay ? `${prettyDate(a.openingDay, { year: "numeric", weekday: "long", month: "long" })} at 7:00 AM` : "opening day (date to be announced)";

  const faqs: { q: string; a: React.ReactNode }[] = [
    {
      q: "How does the $40 pre-booking deal work?",
      a: (
        <>
          Homes that pre-book before {openingText} pay <b>{money(p.prebookResidentialFirst)} per cut for their first {p.prebookResidentialFirstCount} cuts</b>. Any
          extra cuts you pre-book are {money(p.prebookResidentialAfter)} each. The deal is limited to {p.prebookResidentialFirstCount} cuts per house number.
          Business properties pre-book at {money(p.prebookBusiness)} per cut.
        </>
      ),
    },
    {
      q: "What happens on opening day?",
      a: (
        <>
          At 7:00 AM on opening day, pre-booking pricing ends. New bookings are {money(p.regularResidential)} per cut for homes and {money(p.regularBusiness)} for
          businesses. Cuts you already paid for keep the price you booked at.
        </>
      ),
    },
    {
      q: "How do I pay?",
      a: (
        <>
          By Interac e-transfer to <b>{a.etransferEmail}</b>. After you book, you'll get a booking code. Send the exact amount, put your booking code in the
          message, and send it from the email you booked with. We confirm your dates once the e-transfer is received.
        </>
      ),
    },
    {
      q: `Why is my booking only held for ${a.holdHours} hours?`,
      a: (
        <>
          Spots are limited to {a.homeCap} homes this season, and each day has a set number of cuts. To keep it fair, unpaid bookings are held for a maximum of{" "}
          {a.holdHours} hours. If we haven't received your e-transfer by then, the dates are released to other customers. You're welcome to book again if spots
          are still open.
        </>
      ),
    },
    {
      q: "What if it rains on my cut day?",
      a: "Weather happens. If rain or unsafe conditions delay a cut, we move it to the next available day and let you know. You don't lose a paid cut because of weather.",
    },
    {
      q: "What's included in a cut? What are the add-ons?",
      a: (
        <>
          Every visit includes mowing your lawn. You can add <b>trimming ({money(p.addonTrim)})</b> along fences, buildings and obstacles, and{" "}
          <b>blowing ({money(p.addonBlow)})</b> to clear clippings off driveways and walkways. Add-ons are per cut.
        </>
      ),
    },
    {
      q: "Where do you work?",
      a: "Onion Lake Cree Nation first. We plan routes village-first to keep costs down. Rural and acreage homes are welcome. Choose 'Rural' when you book and add directions.",
    },
    {
      q: "What if all 100 spots are taken?",
      a: "You can still join the waitlist. Don't send payment. We'll email you if a spot opens up.",
    },
    {
      q: "Can I cancel or change my dates?",
      a: `Email ${BUSINESS.email} with your booking code. We'll do our best to move your dates if there's room on the calendar.`,
    },
  ];

  return (
    <>
      <SiteHeader />
      <main id="main">
        <section className="hero">
          <div className="wrap">
            <div>
              <p className="kicker">{prebook ? `${a.seasonYear} pre-booking is open` : `${a.seasonYear} season is open`}</p>
              <h1>
                Lock in your <em>{a.seasonYear}</em> lawn season before it fills up.
              </h1>
              <p className="lead">
                Indigenous-owned weekly lawn care for {BUSINESS.serviceArea}. Pick your cut days on our calendar, send an e-transfer, and your yard is on the
                schedule.
              </p>
              <div className="hero-actions">
                <Link className="btn btn-gold" href="/book">
                  {prebook ? "Pre-book my cuts" : "Book my cuts"} →
                </Link>
                <Link className="btn btn-ghost" href="#pricing">
                  See pricing
                </Link>
              </div>
            </div>
            <aside className="hero-card" aria-label="Current offer">
              {prebook ? (
                <>
                  <h2>Pre-booking special</h2>
                  <div className="price-big">
                    {money(p.prebookResidentialFirst)} <span>per cut · first {p.prebookResidentialFirstCount} cuts per home</span>
                  </div>
                  <ul>
                    <li>Extra pre-booked cuts {money(p.prebookResidentialAfter)} each</li>
                    <li>Business properties {money(p.prebookBusiness)} per cut</li>
                    <li>Ends at 7:00 AM on opening day</li>
                  </ul>
                </>
              ) : (
                <>
                  <h2>{a.seasonYear} season pricing</h2>
                  <div className="price-big">
                    {money(p.regularResidential)} <span>per cut · homes</span>
                  </div>
                  <ul>
                    <li>Business properties {money(p.regularBusiness)} per cut</li>
                    <li>
                      Trim {money(p.addonTrim)} · Blowing {money(p.addonBlow)}
                    </li>
                  </ul>
                </>
              )}
              <div className="spots">
                <div className="spots-bar" aria-hidden="true">
                  <i style={{ width: `${pct}%` }} />
                </div>
                <p>
                  <b>{a.homesLeft}</b> of {a.homeCap} home spots left for {a.seasonYear}
                </p>
              </div>
            </aside>
          </div>
        </section>

        <section className="section" id="how">
          <div className="wrap">
            <div className="section-head">
              <p className="kicker">How it works</p>
              <h2>Three steps to secure your spot</h2>
              <p className="lead">No phone tag. Book online in a few minutes, any time.</p>
            </div>
            <div className="grid g3">
              <article className="card">
                <span className="num">1</span>
                <h3>Pick your cut days</h3>
                <p>Enter your house number and choose your dates on the calendar. Green days are open, yellow days are filling up, red days are full.</p>
              </article>
              <article className="card">
                <span className="num">2</span>
                <h3>Send your e-transfer</h3>
                <p>
                  Within <b>{a.holdHours} hours</b>, e-transfer the exact amount to <b>{a.etransferEmail}</b> with your booking code in the message.
                </p>
              </article>
              <article className="card">
                <span className="num">3</span>
                <h3>You're booked</h3>
                <p>Once your payment is matched, your dates are confirmed and you'll get a confirmation email. We handle the rest.</p>
              </article>
            </div>
          </div>
        </section>

        <section className="section alt" id="pricing">
          <div className="wrap">
            <div className="section-head">
              <p className="kicker">{a.seasonYear} pricing</p>
              <h2>Simple, upfront prices</h2>
              <p className="lead">Pay per cut. Book as many weekly cuts as you like. Prices in Canadian dollars.</p>
            </div>
            <div className="grid g2">
              <article className={`card price-card${prebook ? " feature" : ""}`}>
                {prebook && <span className="badge">Best value · now</span>}
                <h3>Pre-booking · before opening day</h3>
                <p className="note">Ends at 7:00 AM on {openingText}.</p>
                <div className="price-row">
                  <span>Homes · first {p.prebookResidentialFirstCount} cuts</span>
                  <strong>{money(p.prebookResidentialFirst)}</strong>
                </div>
                <div className="price-row">
                  <span>Homes · each extra pre-booked cut</span>
                  <strong>{money(p.prebookResidentialAfter)}</strong>
                </div>
                <div className="price-row">
                  <span>Business properties · per cut</span>
                  <strong>{money(p.prebookBusiness)}</strong>
                </div>
              </article>
              <article className={`card price-card${!prebook ? " feature" : ""}`}>
                {!prebook && <span className="badge">Current pricing</span>}
                <h3>In-season · from opening day</h3>
                <p className="note">Starting 7:00 AM on opening day.</p>
                <div className="price-row">
                  <span>Homes · per cut</span>
                  <strong>{money(p.regularResidential)}</strong>
                </div>
                <div className="price-row">
                  <span>Business properties · per cut</span>
                  <strong>{money(p.regularBusiness)}</strong>
                </div>
                <div className="price-row">
                  <span>Add-ons · trimming / blowing</span>
                  <strong>
                    {money(p.addonTrim)} / {money(p.addonBlow)}
                  </strong>
                </div>
              </article>
            </div>
            <p className="note" style={{ marginTop: 18 }}>
              Add-ons are available on every cut, before and after opening day: trimming {money(p.addonTrim)} and blowing {money(p.addonBlow)} per cut. The{" "}
              {money(p.prebookResidentialFirst)} deal is limited to {p.prebookResidentialFirstCount} cuts per house number.
            </p>
            <div style={{ marginTop: 26 }}>
              <Link className="btn btn-dark" href="/book">
                Check open dates →
              </Link>
            </div>
          </div>
        </section>

        <section className="section" id="services">
          <div className="wrap">
            <div className="section-head">
              <p className="kicker">Services</p>
              <h2>What we offer in {a.seasonYear}</h2>
            </div>
            <div className="grid g3">
              <article className="card">
                <h3>Weekly lawn cuts</h3>
                <p>Reliable weekly mowing all season. Choose your days, and we keep your yard looking cared for.</p>
                <span className="badge green">Booking now</span>
              </article>
              <article className="card">
                <h3>Trimming & blowing</h3>
                <p>
                  Trimming along fences, buildings and obstacles ({money(p.addonTrim)}) and blowing clippings off driveways and walkways ({money(p.addonBlow)}).
                </p>
                <span className="badge green">Add to any cut</span>
              </article>
              <article className="card">
                <h3>Spring cleanup</h3>
                <p>Yard cleanups through our partner, CGC Landscaping. Online booking is coming soon.</p>
                <span className="badge grey">Coming soon</span>
              </article>
            </div>
          </div>
        </section>

        <section className="section dark" id="about">
          <div className="wrap split">
            <div>
              <p className="kicker">About ASRAN</p>
              <h2>Locally owned. Community first.</h2>
              <p className="lead">
                ASRAN Property Services is an Indigenous-owned business founded by {BUSINESS.owner} to give families in {BUSINESS.serviceArea} dependable yard care
                and to create local jobs.
              </p>
              <ul className="checks">
                <li>Built in the spirit of wâhkôhtowin, taking care of each other and our community</li>
                <li>Fully insured with $2 million liability coverage</li>
                <li>Village-first routes for on-time, affordable service</li>
                <li>Respect for every home, gate and garden we visit</li>
              </ul>
            </div>
            <img src="/community.jpg" alt="Freshly cut lawn at sunset in a northern community" width={1672} height={941} />
          </div>
        </section>

        <section className="section" id="faq">
          <div className="wrap">
            <div className="section-head">
              <p className="kicker">Booking terms & FAQ</p>
              <h2>Good to know before you book</h2>
            </div>
            <div className="faq">
              {faqs.map((f) => (
                <details key={f.q}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="section alt" id="contact">
          <div className="wrap split">
            <div>
              <p className="kicker">Contact</p>
              <h2>Questions? We're happy to help.</h2>
              <p className="lead">
                Email <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>. Include your house number and booking code if you have one.
              </p>
              <div className="hero-actions">
                <Link className="btn btn-gold" href="/book">
                  Pre-book now
                </Link>
                <Link className="btn btn-line" href="/book/find">
                  Check my booking
                </Link>
              </div>
            </div>
            <div className="card">
              <h3>Booking at a glance</h3>
              <ul className="checks">
                <li>{a.homeCap} homes maximum for {a.seasonYear}</li>
                <li>Payment by Interac e-transfer only</li>
                <li>Unpaid bookings held {a.holdHours} hours maximum</li>
                <li>Service days {serviceDays}</li>
              </ul>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
