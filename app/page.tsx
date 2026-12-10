import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { ServiceArea } from "@/components/ServiceArea";
import { SiteHeader } from "@/components/SiteHeader";
import { loadAll, publicAvailability } from "@/lib/bookings";
import { BUSINESS } from "@/lib/config";
import { money, prettyDate } from "@/lib/pricing";

export const dynamic = "force-dynamic";


export default async function HomePage() {
  const { settings, bookings } = await loadAll();
  const a = publicAvailability(settings, bookings);
  const p = a.prices;
  const prebook = a.mode === "prebook";
  const serviceDays = "Monday to Friday";
  const pkg = money(p.prebookResidentialFirst * p.prebookResidentialFirstCount);

  const faqs: { q: string; a: React.ReactNode }[] = [
    {
      q: "How does pre-booking work?",
      a: (
        <>
          The first {a.homeCap} homes pay {pkg} up front for their first {p.prebookResidentialFirstCount} cuts ({money(p.prebookResidentialFirst)} each). Cut 1 is in week 1 (
          {a.week1Label}). After week 1, you pick the week for cut 2 from your booking page. It&apos;s already paid, so it shows as $0. One pre-booking per house number.
        </>
      ),
    },
    {
      q: "What happens after the pre-booking spots are gone?",
      a: (
        <>
          Cuts are {money(p.regularResidential)} for homes and {money(p.regularBusiness)} for businesses. You can still book and pay right away, and we put you on the list for
          week 2 onward. Once the regular season opens, you can book one cut at a time or prepay several and pick a week for each one whenever you want it.
        </>
      ),
    },
    {
      q: "Do I pick my day?",
      a: "You pick the week. We group homes that are close together into each day's route so we can cut more lawns, and we email you your exact day once it's set (by 6 PM the evening before at the latest).",
    },
    {
      q: "How do I pay?",
      a: (
        <>
          By Interac e-transfer to <b>{a.etransferEmail}</b>. When you book, you get a booking code. Send the exact amount from the email you booked with and put
          your code in the message. Your booking is confirmed once the payment arrives.
        </>
      ),
    },
    {
      q: `Why is my booking only held for ${a.holdHours} hours?`,
      a: (
        <>
          Each week has a set number of spots. To keep it fair, unpaid bookings are held for up to {a.holdHours} hours. If the e-transfer hasn&apos;t arrived by
          then, the spot goes to someone else. You can book again if there&apos;s still room.
        </>
      ),
    },
    {
      q: "What if it rains on my cut day?",
      a: "Everything moves over one day and we email you your new day. You don't lose a paid cut because of weather.",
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
      q: "Can I change or cancel my dates?",
      a: `Email ${BUSINESS.email} with your booking code and we'll move your week if there's room.`,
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
              Weekly lawn cuts from an Indigenous-owned business in {BUSINESS.serviceArea}. Choose your week, send an e-transfer, and your yard is on our schedule.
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
                    <p className="what">
                      a cut: {pkg} for your first {p.prebookResidentialFirstCount} cuts when you pre-book
                    </p>
                    <p className="then">
                      First {a.homeCap} homes only. Then {money(p.regularResidential)} a cut. Businesses {money(p.regularBusiness)} a cut.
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
                  {a.homesLeft} of {a.homeCap} pre-booking spots left
                </h2>
                <p>The first {a.homeCap} homes get the pre-booking price and a spot in week 1.</p>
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
                <h3>Pick your week</h3>
                <p>Enter your house number, tap your house on the map and choose your week. We work out the best day for your area.</p>
              </li>
              <li>
                <h3>Send your e-transfer</h3>
                <p>
                  Within {a.holdHours} hours, send the exact amount to {a.etransferEmail} with your booking code in the message.
                </p>
              </li>
              <li>
                <h3>You're on the schedule</h3>
                <p>We match your payment and confirm your booking. When your day&apos;s route is set, we email you your day.</p>
              </li>
            </ol>
          </div>
        </section>

        <section className="section sage" id="pricing" aria-labelledby="price-title">
          <div className="wrap">
            <div className="section-head">
              <h2 id="price-title">{a.seasonYear} prices</h2>
              <p className="lead">Pay for each cut, or prepay several and pick the weeks as you go.</p>
            </div>
            <div className="price-board">
              <div className={`price-col${prebook ? " now" : ""}`}>
                {prebook && <span className="tag">Available now</span>}
                <h3>Pre-booking</h3>
                <p className="when">First {a.homeCap} homes, week 1</p>
                <div className="price-line">
                  <span>Homes, first {p.prebookResidentialFirstCount} cuts</span>
                  <b>{pkg}</b>
                </div>
                <div className="price-line">
                  <span>That&apos;s per cut</span>
                  <b>{money(p.prebookResidentialFirst)}</b>
                </div>
              </div>
              <div className={`price-col${!prebook ? " now" : ""}`}>
                {!prebook && <span className="tag">Current prices</span>}
                <h3>Regular season</h3>
                <p className="when">After pre-booking fills</p>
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
              <h2 id="closer-title">{prebook ? `${a.homesLeft} pre-booking spots left for ${a.seasonYear}.` : `Book your ${a.seasonYear} cuts.`}</h2>
              <p>
                Service {serviceDays}. Interac e-transfer only. Questions: {BUSINESS.email}
              </p>
            </div>
            <div className="hero-actions">
              <Link className="btn btn-gold" href="/book">
                {prebook ? "Pre-book my cuts" : "Book my cuts"}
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
