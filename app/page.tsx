import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { ServiceArea } from "@/components/ServiceArea";
import { SiteHeader } from "@/components/SiteHeader";
import { loadAll, publicAvailability } from "@/lib/bookings";
import { BUSINESS } from "@/lib/config";
import { money, prettyDate } from "@/lib/pricing";

export const dynamic = "force-dynamic";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default async function HomePage() {
  const { settings, bookings } = await loadAll();
  const a = publicAvailability(settings, bookings);
  const p = a.prices;
  const prebook = a.phase === "prebook";
  const ops = [...a.operatingDays].sort();
  const serviceDays =
    ops.length > 2 && ops.every((d, i) => i === 0 || d === ops[i - 1] + 1)
      ? `${DAY_NAMES[ops[0]]} to ${DAY_NAMES[ops[ops.length - 1]]}`
      : ops.map((d) => DAY_NAMES[d]).join(", ");
  const openingDate = a.openingDay ? prettyDate(a.openingDay, { year: "numeric", weekday: "long", month: "long" }) : null;
  const openingText = openingDate ? `7:00 AM on ${openingDate}` : "7:00 AM on opening day";

  const faqs: { q: string; a: React.ReactNode }[] = [
    {
      q: "How does the $40 pre-booking price work?",
      a: (
        <>
          Homes that book before {openingText} pay {money(p.prebookResidentialFirst)} a cut for their first {p.prebookResidentialFirstCount} cuts. Any extra cuts
          you book before then are {money(p.prebookResidentialAfter)} each. Each house number can get the {money(p.prebookResidentialFirst)} price on{" "}
          {p.prebookResidentialFirstCount} cuts. Businesses pre-book at {money(p.prebookBusiness)} a cut.
        </>
      ),
    },
    {
      q: "What changes on opening day?",
      a: (
        <>
          At 7:00 AM on opening day, new bookings move to {money(p.regularResidential)} a cut for homes and {money(p.regularBusiness)} for businesses. Cuts you
          already paid for keep the price you booked at.
          {!openingDate && " We'll announce the date here as soon as it's set."}
        </>
      ),
    },
    {
      q: "How do I pay?",
      a: (
        <>
          By Interac e-transfer to <b>{a.etransferEmail}</b>. When you book, you get a booking code. Send the exact amount from the email you booked with and put
          your code in the message. Your dates are confirmed once the payment arrives.
        </>
      ),
    },
    {
      q: `Why is my booking only held for ${a.holdHours} hours?`,
      a: (
        <>
          There are {a.homeCap} home spots this season and a set number of cuts each day. To keep it fair, unpaid bookings are held for up to {a.holdHours} hours.
          If the e-transfer hasn't arrived by then, the dates go back on the calendar for someone else. You can book again if there's still room.
        </>
      ),
    },
    {
      q: "What if it rains on my cut day?",
      a: "We move your cut to the next open day and let you know. You don't lose a paid cut because of weather.",
    },
    {
      q: "What's included in a cut?",
      a: (
        <>
          Every visit includes mowing. Add trimming for {money(p.addonTrim)} to tidy fence lines, buildings and anything the mower can't reach, and blowing for{" "}
          {money(p.addonBlow)} to clear clippings off driveways and walkways.
        </>
      ),
    },
    {
      q: "Do you come out to rural homes?",
      a: "Yes. We plan routes through the village first to keep prices down, and rural and acreage homes are welcome. Pick 'Rural / acreage' when you book and tell us how to find you.",
    },
    {
      q: `What happens when all ${a.homeCap} spots are gone?`,
      a: "You can still join the waitlist through the booking form. Don't send payment. We'll email you if a spot opens.",
    },
    {
      q: "Can I change or cancel my dates?",
      a: `Email ${BUSINESS.email} with your booking code and we'll move your dates if there's room on the calendar.`,
    },
  ];

  return (
    <>
      <SiteHeader />
      <main id="main">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-photo" aria-hidden="true" />
          <div className="wrap hero-top">
            <h1 id="hero-title">Your {a.seasonYear} lawn season starts here.</h1>
            <p className="lead">
              Weekly lawn cuts from an Indigenous-owned business in {BUSINESS.serviceArea}. Choose your days, send an e-transfer, and your yard is on our schedule.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-gold" href="/book">
                {prebook ? "Pre-book my cuts" : "Book my cuts"}
              </Link>
              <Link className="btn btn-ghost" href="#how">
                See how it works
              </Link>
            </div>
          </div>

          <div className="lawn">
            <div className="wrap lawn-inner">
              <div className="offer">
                {prebook ? (
                  <>
                    <div className="big">
                      <sup>$</sup>
                      {p.prebookResidentialFirst}
                    </div>
                    <p className="what">a cut for your first {p.prebookResidentialFirstCount} cuts when you book before opening day</p>
                    <p className="then">
                      Extra cuts {money(p.prebookResidentialAfter)}. Businesses {money(p.prebookBusiness)} a cut.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="big">
                      <sup>$</sup>
                      {p.regularResidential}
                    </div>
                    <p className="what">a cut for homes this season</p>
                    <p className="then">Businesses {money(p.regularBusiness)} a cut.</p>
                  </>
                )}
              </div>

              <div className="spots-card">
                <h2>
                  {a.homesLeft} of {a.homeCap} home spots left
                </h2>
                <p>We're taking {a.homeCap} homes in our first season so every yard gets proper care.</p>
                <div className="blades" role="img" aria-label={`${a.homesBooked} of ${a.homeCap} home spots booked`}>
                  {Array.from({ length: a.homeCap }, (_, i) => (
                    <span key={i} className={`blade${i < a.homesBooked ? " taken" : ""}`} />
                  ))}
                </div>
                <div className="blades-key" aria-hidden="true">
                  <span>
                    <i style={{ background: "var(--gold)" }} />
                    Booked
                  </span>
                  <span>
                    <i style={{ background: "rgba(240,217,143,.3)" }} />
                    Still open
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="how" aria-labelledby="how-title">
          <div className="wrap">
            <div className="section-head">
              <h2 id="how-title">Booking takes about five minutes</h2>
              <p className="lead">No phone tag. Book from your phone any time, day or night.</p>
            </div>
            <ol className="steps-line">
              <li>
                <h3>Pick your cut days</h3>
                <p>Enter your house number and tap the days you want on the calendar. Green days are open and red days are full.</p>
              </li>
              <li>
                <h3>Send your e-transfer</h3>
                <p>
                  Within {a.holdHours} hours, send the exact amount to {a.etransferEmail} with your booking code in the message.
                </p>
              </li>
              <li>
                <h3>You're on the schedule</h3>
                <p>We match your payment, confirm your dates and email you. Then we take care of the yard.</p>
              </li>
            </ol>
          </div>
        </section>

        <section className="section sage" id="pricing" aria-labelledby="price-title">
          <div className="wrap">
            <div className="section-head">
              <h2 id="price-title">{a.seasonYear} prices</h2>
              <p className="lead">You pay for each cut and book as many weeks as you like.</p>
            </div>
            <div className="price-board">
              <div className={`price-col${prebook ? " now" : ""}`}>
                {prebook && <span className="tag">Available now</span>}
                <h3>Pre-booking</h3>
                <p className="when">Until {openingText}</p>
                <div className="price-line">
                  <span>Homes, first {p.prebookResidentialFirstCount} cuts</span>
                  <b>{money(p.prebookResidentialFirst)}</b>
                </div>
                <div className="price-line">
                  <span>Homes, each extra cut</span>
                  <b>{money(p.prebookResidentialAfter)}</b>
                </div>
                <div className="price-line">
                  <span>Businesses, per cut</span>
                  <b>{money(p.prebookBusiness)}</b>
                </div>
              </div>
              <div className={`price-col${!prebook ? " now" : ""}`}>
                {!prebook && <span className="tag">Current prices</span>}
                <h3>In season</h3>
                <p className="when">From {openingText}</p>
                <div className="price-line">
                  <span>Homes, per cut</span>
                  <b>{money(p.regularResidential)}</b>
                </div>
                <div className="price-line">
                  <span>Businesses, per cut</span>
                  <b>{money(p.regularBusiness)}</b>
                </div>
              </div>
            </div>
            <div className="addon-strip">
              <span>Add to any cut:</span>
              <span>
                <b>{money(p.addonTrim)}</b>trimming
              </span>
              <span>
                <b>{money(p.addonBlow)}</b>blowing
              </span>
              <Link className="btn btn-dark" href="/book" style={{ marginLeft: "auto" }}>
                Check open dates
              </Link>
            </div>
          </div>
        </section>

        <section className="section" id="services" aria-labelledby="svc-title">
          <div className="wrap">
            <div className="section-head">
              <h2 id="svc-title">What we do</h2>
            </div>
            <div className="svc">
              <article>
                <span className="badge green">Booking now</span>
                <h3 style={{ marginTop: 14 }}>Weekly lawn cuts</h3>
                <p>Mowing on the days you choose, all season long.</p>
              </article>
              <article>
                <span className="badge green">Add to any cut</span>
                <h3 style={{ marginTop: 14 }}>Trimming and blowing</h3>
                <p>Clean edges along fences and buildings, and clear driveways and walkways before we leave.</p>
              </article>
              <article>
                <span className="badge grey">Coming soon</span>
                <h3 style={{ marginTop: 14 }}>Spring cleanup</h3>
                <p>Yard cleanups with our partner, CGC Landscaping. You'll be able to book these online soon.</p>
              </article>
            </div>
          </div>
        </section>

        <section className="section sage" id="area" aria-labelledby="area-title">
          <div className="wrap">
            <div className="section-head">
              <h2 id="area-title">Where we work</h2>
              <p className="lead">
                We cut one colour area at a time so we finish one part of the Nation before moving to the next. Find your area below. When you
                book, we&apos;ll email you the evening before we come. We take up to {a.dailyCapacity} homes a day, so book early to get your spot.
              </p>
            </div>
            <ServiceArea zones={a.zones} />
          </div>
        </section>

        <section className="section forest" id="about" aria-labelledby="about-title">
          <div className="wrap split">
            <div>
              <h2 id="about-title">Owned here. Working here.</h2>
              <p className="lead">
                {BUSINESS.owner} started ASRAN Property Services to give families in {BUSINESS.serviceArea} yard care they can count on, and to create jobs for
                people at home.
              </p>
              <ul className="values">
                <li>Guided by wâhkôhtowin: we look after each other and our community</li>
                <li>Insured with $2 million in liability coverage</li>
                <li>Routes planned village-first so we show up on time</li>
                <li>Respect for every home, gate and garden we visit</li>
              </ul>
            </div>
            <div className="photo-frame">
              <img src="/community.jpg" alt="A freshly cut lawn at sunset with spruce and birch trees" width={1672} height={941} />
            </div>
          </div>
        </section>

        <section className="section" id="faq" aria-labelledby="faq-title">
          <div className="wrap faq-grid">
            <div>
              <h2 id="faq-title">Questions and booking terms</h2>
              <p className="lead">
                Still unsure? Email <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a> with your house number.
              </p>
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

        <section className="closer" id="contact" aria-labelledby="closer-title">
          <div className="wrap">
            <div>
              <h2 id="closer-title">{a.homesLeft > 0 ? `${a.homesLeft} spots left for ${a.seasonYear}.` : `The ${a.seasonYear} season is full.`}</h2>
              <p>
                Service {serviceDays}. Interac e-transfer only. Questions: {BUSINESS.email}
              </p>
            </div>
            <div className="hero-actions">
              <Link className="btn btn-gold" href="/book">
                {a.homesLeft > 0 ? "Pre-book my cuts" : "Join the waitlist"}
              </Link>
              <Link className="btn btn-ghost" href="/book/find">
                Check my booking
              </Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
