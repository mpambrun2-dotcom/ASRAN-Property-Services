import Link from "next/link";
import { SiteFooter } from "@/components/SiteFooter";
import { PrizeDraw } from "@/components/PrizeDraw";
import { ServiceArea } from "@/components/ServiceArea";
import { YardSizes } from "@/components/YardSizes";
import { SiteHeader } from "@/components/SiteHeader";
import { loadAll, publicAvailability } from "@/lib/bookings";
import { BUSINESS } from "@/lib/config";
import { money } from "@/lib/pricing";
import { listReviews } from "@/lib/store";

export const dynamic = "force-dynamic";


export default async function HomePage() {
  const { settings, bookings, locks } = await loadAll();
  const a = publicAvailability(settings, bookings, locks);
  // Real customer reviews the owner chose to show (only ones the customer allowed us to post).
  const reviews = (await listReviews().catch(() => []))
    .filter((r) => r.featured && r.publicOk)
    .sort((x, y) => y.updatedAt.localeCompare(x.updatedAt))
    .slice(0, 6);
  const p = a.prices;
  const prebook = a.prebook.open;

  const faqs: { q: string; a: React.ReactNode }[] = [
    {
      q: "How does the pre-booking price work?",
      a: (
        <>
          The first {a.prebook.cap} cuts of the season, {a.prebook.label}, are {money(p.prebookResidentialFirst)} each, or {money(p.prebookLargeYard)} for a large
          yard. You can book one cut a week for each house number. The price lasts until those weeks are full.
        </>
      ),
    },
    {
      q: "What happens when pre-booking is full?",
      a: (
        <>
          Cuts are {money(p.regularResidential)} each, {money(p.regularResidential + p.largeYardExtra)} for a large yard and {money(p.regularBusiness)} for businesses.
          Weeks open one at a time: when a week fills up, the next one opens for booking. You can book one cut, or pay for several up front and pick each week as
          it opens.
        </>
      ),
    },
    {
      q: "Is there a different price for big yards?",
      a: (
        <>
          Yes. A standard yard is about the size of a subdivision lot. Large yards take more time, so they are {money(p.prebookLargeYard)} a cut while pre-booking
          lasts and {money(p.regularResidential + p.largeYardExtra)} after. We estimate your size from our map when you book and confirm it on our first visit. See{" "}
          <a href="#yards">Standard or large yard?</a> for pictures.
        </>
      ),
    },
    {
      q: "Do I pick the day?",
      a: "You pick the week. We plan our routes so homes close together are cut on the same day, then email you your exact day once that day's route is set.",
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
      a: "We move your cut to the next day (weekends included) and email you your new day. You don't lose a paid cut because of weather.",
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
      q: "What if a week is full?",
      a: "You'll see the weeks that are open when you book. When a week fills up, the next one opens.",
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
                    <p className="what">a cut for the first {a.prebook.cap} cuts, {a.prebook.label}</p>
                    <p className="then">
                      Large yards {money(p.prebookLargeYard)}. Once those weeks are full, cuts are {money(p.regularResidential)}, or{" "}
                      {money(p.regularResidential + p.largeYardExtra)} for a large yard.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="big">
                      <sup>$</sup>
                      {p.regularResidential}
                    </div>
                    <p className="what">a cut for homes this season</p>
                    <p className="then">Large yards {money(p.regularResidential + p.largeYardExtra)}. Businesses {money(p.regularBusiness)}.</p>
                  </>
                )}
              </div>

              <div className="spots-card">
                <h2>{prebook ? `${a.prebook.left} of ${a.prebook.cap} pre-booking spots left` : "Pre-booking is full"}</h2>
                <p>
                  {prebook
                    ? `Book your cut for ${a.prebook.label} while spots last.`
                    : `You can still book at ${money(p.regularResidential)} a cut. A new week opens each time one fills up.`}
                </p>
                <div className="blades" role="img" aria-label={`${a.prebook.cap - a.prebook.left} of ${a.prebook.cap} pre-booking spots booked`}>
                  {Array.from({ length: a.prebook.cap }, (_, i) => (
                    <span key={i} className={`blade${i < a.prebook.cap - a.prebook.left ? " taken" : ""}`} />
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

        {prebook && <PrizeDraw />}

        <section className="section" id="how" aria-labelledby="how-title">
          <div className="wrap">
            <div className="section-head">
              <h2 id="how-title">Booking takes about five minutes</h2>
              <p className="lead">
                No phone tag. Book from your phone any time, day or night. <Link href="/how-booking-works">See every step and the emails you&apos;ll get</Link>
              </p>
            </div>
            <ol className="steps-line">
              <li>
                <h3>Pick your week</h3>
                <p>Enter your house number, tap your home on the map and choose your week. We email you your exact day once your route is set.</p>
              </li>
              <li>
                <h3>Send your e-transfer</h3>
                <p>
                  Within {a.holdHours} hours, send the exact amount to {a.etransferEmail} with your booking code in the message.
                </p>
              </li>
              <li>
                <h3>You're on the schedule</h3>
                <p>We match your payment and confirm your booking. Then we email you your day and take care of the yard.</p>
              </li>
            </ol>
          </div>
        </section>

        <section className="section sage" id="pricing" aria-labelledby="price-title">
          <div className="wrap">
            <div className="section-head">
              <h2 id="price-title">{a.seasonYear} prices</h2>
              <p className="lead">You pay for each cut. Weeks open one at a time: when a week fills up, the next one opens for booking.</p>
            </div>
            <div className="price-board">
              <div className={`price-col${prebook ? " now" : ""}`}>
                {prebook && <span className="tag">Available now</span>}
                <h3>Pre-booking</h3>
                <p className="when">First {a.prebook.cap} cuts, {a.prebook.label}</p>
                <div className="price-line">
                  <span>Homes, standard yard, per cut</span>
                  <b>{money(p.prebookResidentialFirst)}</b>
                </div>
                <div className="price-line">
                  <span>Homes, large yard, per cut</span>
                  <b>{money(p.prebookLargeYard)}</b>
                </div>
                <div className="price-line">
                  <span>Businesses, per cut</span>
                  <b>{money(p.prebookBusiness)}</b>
                </div>
              </div>
              <div className={`price-col${!prebook ? " now" : ""}`}>
                {!prebook && <span className="tag">Current prices</span>}
                <h3>Regular season</h3>
                <p className="when">Once pre-booking is full, for the rest of the season</p>
                <div className="price-line">
                  <span>Homes, standard yard, per cut</span>
                  <b>{money(p.regularResidential)}</b>
                </div>
                <div className="price-line">
                  <span>Homes, large yard, per cut</span>
                  <b>{money(p.regularResidential + p.largeYardExtra)}</b>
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
                Check open weeks
              </Link>
            </div>
          </div>
        </section>

        <section className="section" id="yards" aria-labelledby="yards-title">
          <div className="wrap">
            <div className="section-head">
              <h2 id="yards-title">Standard or large yard?</h2>
              <p className="lead">Bigger yards take longer to cut, so the price depends on your yard size. Here&apos;s how to tell which one you have.</p>
            </div>
            <YardSizes standard={p.regularResidential} large={p.regularResidential + p.largeYardExtra} prebookStandard={p.prebookResidentialFirst} prebookLarge={p.prebookLargeYard} />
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
                <p>Mowing in the weeks you choose, all season long.</p>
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
                We plan each day around homes that are close together, so we spend our time cutting instead of driving. Find your area below. Once
                your day&apos;s route is set, we&apos;ll email you the day we&apos;re coming.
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

        {reviews.length > 0 && (
          <section className="section" id="reviews" aria-labelledby="reviews-title">
            <div className="wrap">
              <div className="section-head">
                <h2 id="reviews-title">What our customers say</h2>
                <p className="lead">Real reviews from homes we&apos;ve cut, shared with their permission.</p>
              </div>
              <div className="review-grid">
                {reviews.map((r) => (
                  <figure className="review-card" key={r.id}>
                    <div className="rs" role="img" aria-label={`${r.rating} out of 5 stars`}>
                      {"★".repeat(r.rating)}
                      <span style={{ color: "#d9d6c8" }}>{"★".repeat(5 - r.rating)}</span>
                    </div>
                    {r.comment && <blockquote>&ldquo;{r.comment}&rdquo;</blockquote>}
                    <figcaption>
                      {r.firstName}
                      {r.area ? `, ${r.area}` : ""}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </section>
        )}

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
              <h2 id="closer-title">{a.prebook.open ? `${a.prebook.left} pre-booking spots left for ${a.seasonYear}.` : `Book your ${a.seasonYear} cuts.`}</h2>
              <p>Service Monday to Friday. Interac e-transfer only. Questions: {BUSINESS.email}</p>
            </div>
            <div className="hero-actions">
              <Link className="btn btn-gold" href="/book">
                {a.prebook.open ? "Pre-book my cuts" : "Book my cuts"}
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
