import Link from "next/link";

const PRIZES = [
  { img: "/prizes/cedar-bench.jpg", name: "Cedar bench", text: "Two seats with a centre table, worth $500" },
  { img: "/prizes/ugly-stik.jpg", name: "Ugly Stik GX2", text: "Baitcast rod and reel combo" },
  { img: "/prizes/indoor-golf.jpg", name: "Indoor golf for two", text: "2 hours at the Lloydminster Indoor Golf Centre" },
  { img: "/prizes/snow-racer.jpg", name: "Stiga Snow Racer", text: "Kids' GT ski sled, ages 5+" },
];

/** Early Booking Draw: same prizes and wording as the posters. */
export function PrizeDraw() {
  return (
    <section className="section forest" id="draw" aria-labelledby="draw-title">
      <div className="wrap">
        <div className="draw-top">
          <div>
            <p className="draw-name">Early Booking Draw</p>
            <h2 id="draw-title">Win a $900 patio set</h2>
            <p className="lead">
              The first 100 newcomers to pre-book are entered to win the patio set or one of 4 more prizes. Once your booking is secured, you&apos;re in the draw.
            </p>
            <p>
              <b>The draw will be made as soon as the 100 spots are filled.</b>
            </p>
            <Link className="btn btn-gold" href="/book">
              Pre-book to enter
            </Link>
          </div>
          <img src="/prizes/patio-set.jpg" alt="Patio set with four cushioned chairs, a table and an umbrella" />
        </div>
        <ul className="prizes">
          {PRIZES.map((p) => (
            <li key={p.name}>
              <img src={p.img} alt="" loading="lazy" />
              <h3>{p.name}</h3>
              <p>{p.text}</p>
            </li>
          ))}
        </ul>
        <p className="draw-note">Prize values are estimated retail prices.</p>
      </div>
    </section>
  );
}
