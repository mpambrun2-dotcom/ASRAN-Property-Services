import { money } from "@/lib/pricing";

/** Explains standard vs large yards to customers, with a top-down diagram of each. */
export function YardSizes({ standard, large, prebookStandard, prebookLarge }: { standard: number; large: number; prebookStandard: number; prebookLarge: number }) {
  return (
    <div className="yards">
      <div className="yard-cards">
        <figure className="yard-card">
          <YardDiagram kind="standard" />
          <figcaption>
            <span className="yard-price">{money(standard)}</span>
            <h3>Standard yard</h3>
            <p>
              About the size of a subdivision lot. Houses are close together, roughly <b>a football field or less</b> from the next house (60 to 90 metres).
              Most homes in the subdivisions and around the village are standard.
            </p>
          </figcaption>
        </figure>
        <figure className="yard-card">
          <YardDiagram kind="large" />
          <figcaption>
            <span className="yard-price">{money(large)}</span>
            <h3>Large yard</h3>
            <p>
              More grass to cut than a subdivision lot, like many homes on rural roads and acreages where the next house is farther away. It takes us longer to
              mow and trim, so it&apos;s {money(large - standard)} more a cut.
            </p>
          </figcaption>
        </figure>
      </div>
      <ul className="yard-notes">
        <li>
          <b>
            While pre-booking lasts, standard yards are {money(prebookStandard)} a cut and large yards are {money(prebookLarge)}.
          </b>{" "}
          The prices above are for the rest of the season.
        </li>
        <li>When you tap your house on the booking map, we show you your yard size and price before you pay.</li>
        <li>We estimate the size from our map, then confirm it on our first visit.</li>
        <li>If your size changes after we see it, only your future bookings change. What you&apos;ve already paid stays the same.</li>
      </ul>
    </div>
  );
}

/** Top-down view: lawn (green), house (roof), neighbours, and a distance marker. */
function YardDiagram({ kind }: { kind: "standard" | "large" }) {
  const big = kind === "large";
  return (
    <svg viewBox="0 0 320 200" className="yard-svg" role="img" aria-label={big ? "A large yard: a house with a wide lawn and neighbours far away" : "A standard yard: a house on a subdivision lot with neighbours close by"}>
      <rect x="0" y="0" width="320" height="200" rx="14" fill="#e9efe2" />
      {/* road */}
      <rect x="0" y="168" width="320" height="22" fill="#cfd3c8" />
      <line x1="0" y1="179" x2="320" y2="179" stroke="#f4f1e6" strokeWidth="2" strokeDasharray="10 8" />
      {big ? (
        <>
          {/* one wide lawn */}
          <rect x="40" y="22" width="240" height="138" rx="10" fill="#7fb36a" stroke="#4f8a43" strokeWidth="2" />
          <House x={142} y={96} />
          {/* far neighbours, cut off at the edges */}
          <House x={-14} y={96} faded />
          <House x={300} y={96} faded />
          <Measure x1={60} x2={260} y={54} label="Lots of lawn to cut" />
        </>
      ) : (
        <>
          {/* three subdivision lots side by side */}
          {[18, 120, 222].map((x, i) => (
            <rect key={x} x={x} y="62" width="80" height="98" rx="6" fill={i === 1 ? "#7fb36a" : "#b9d3a9"} stroke={i === 1 ? "#4f8a43" : "#9cbb8a"} strokeWidth="2" />
          ))}
          <House x={40} y={92} faded />
          <House x={142} y={92} />
          <House x={244} y={92} faded />
          <Measure x1={160} x2={262} y={46} label="60-90 m to next house" />
        </>
      )}
    </svg>
  );
}

function House({ x, y, faded }: { x: number; y: number; faded?: boolean }) {
  return (
    <g opacity={faded ? 0.45 : 1} aria-hidden="true">
      <rect x={x} y={y} width="36" height="30" rx="3" fill="#8a5a3c" />
      <path d={`M${x - 4} ${y + 2} L${x + 18} ${y - 14} L${x + 40} ${y + 2} Z`} fill="#0f2a1a" />
    </g>
  );
}

function Measure({ x1, x2, y, label }: { x1: number; x2: number; y: number; label: string }) {
  return (
    <g aria-hidden="true">
      <line x1={x1} y1={y} x2={x2} y2={y} stroke="#0f2a1a" strokeWidth="2" />
      <line x1={x1} y1={y - 6} x2={x1} y2={y + 6} stroke="#0f2a1a" strokeWidth="2" />
      <line x1={x2} y1={y - 6} x2={x2} y2={y + 6} stroke="#0f2a1a" strokeWidth="2" />
      <text x={(x1 + x2) / 2} y={y - 8} textAnchor="middle" fontSize="13" fontWeight="700" fill="#0f2a1a" fontFamily="system-ui, sans-serif">
        {label}
      </text>
    </g>
  );
}
