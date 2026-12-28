"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Availability } from "@/lib/bookings";
import { buildQuote, cutPrice, money, weekLabel } from "@/lib/pricing";
import type { BookingPlan, CustomerType } from "@/lib/types";
import { zoneLabel } from "@/lib/zones";
import dynamic from "next/dynamic";
import type { Pin } from "./HomePicker";

const HomePicker = dynamic(() => import("./HomePicker").then((m) => m.HomePicker), {
  ssr: false,
  loading: () => <div className="home-picker zone-map-loading">Loading map</div>,
});

type Form = {
  customerType: CustomerType;
  houseNumber: string;
  zoneId: string;
  area: string;
  directions: string;
  name: string;
  businessName: string;
  email: string;
  phone: string;
  notes: string;
  isHomeowner: boolean;
  homeownerName: string;
  dogs: boolean;
  access: string;
  website: string; // honeypot
};

const STEPS = ["Your property", "Your week", "Add-ons and review"];

export function BookingWizard({ initial }: { initial: Availability }) {
  const router = useRouter();
  const [avail, setAvail] = useState(initial);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>({
    customerType: "residential",
    houseNumber: "",
    zoneId: "",
    area: "",
    directions: "",
    name: "",
    businessName: "",
    email: "",
    phone: "",
    notes: "",
    isHomeowner: true,
    homeownerName: "",
    dogs: false,
    access: "",
    website: "",
  });
  const [pin, setPin] = useState<Pin | null>(null);
  const [showZones, setShowZones] = useState(false);
  const [regularPlan, setRegularPlan] = useState<"one-time" | "prepaid">("one-time");
  const [week, setWeek] = useState<string | null>(null);
  const [cutCount, setCutCount] = useState(4);
  const [addons, setAddons] = useState({ trim: false, blow: false });
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const p = avail.prices;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  // The week decides the price: pre-booking weeks are one cut each, regular weeks can also be prepaid in bulk.
  const picked = avail.weeks.find((w) => w.week === week) ?? null;
  const prebookOnSale = avail.weeks.some((w) => w.prebook);
  const isPrebook = picked ? picked.prebook : prebookOnSale;
  const plan: BookingPlan = isPrebook ? "prebook" : regularPlan;

  async function refreshAvail() {
    try {
      // Weeks with room for this home (a large yard needs more room than a standard one).
      const q = pin && form.zoneId ? `?${new URLSearchParams({ zone: form.zoneId, lat: String(pin.lat), lng: String(pin.lng), yard: pin.yard ?? "standard" })}` : "";
      const res = await fetch(`/api/availability${q}`, { cache: "no-store" });
      if (!res.ok) return;
      const fresh = (await res.json()) as Availability;
      setAvail(fresh);
      setWeek((w) => (fresh.weeks.some((x) => x.week === w) ? w : null));
    } catch {
      /* keep last known */
    }
  }
  // Load the weeks on sale (with how full each is) when the customer reaches the week step.
  useEffect(() => {
    if (step === 1) refreshAvail();
  }, [step]);

  const weeksChosen = picked ? [picked.week] : [];
  const quote = useMemo(
    () => buildQuote({ customerType: form.customerType, plan, weeks: weeksChosen, cutCount, addons, yard: pin?.yard }, { prices: p }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form.customerType, plan, weeksChosen.join(), cutCount, addons, p, pin?.yard],
  );

  const zone = avail.zones.find((z) => z.id === form.zoneId) ?? null;

  function validateStep(s: number): boolean {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (!form.houseNumber.trim()) e.houseNumber = "Enter your house number.";
      if (!form.isHomeowner && !form.homeownerName.trim()) e.homeownerName = "Enter the name of the registered homeowner.";
      if (!pin) e.pin = "Tap your house on the map.";
      if (!form.zoneId) e.zoneId = "Choose the colour zone for your area.";
      if (!form.name.trim()) e.name = "Enter your name.";
      if (form.customerType === "business" && !form.businessName.trim()) e.businessName = "Enter the business name.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) e.email = "Enter a valid email address.";
      if (form.phone.replace(/\D/g, "").length < 10) e.phone = "Enter a 10-digit phone number.";
    }
    if (s === 1) {
      if (!picked) e.week = "Choose your week.";
    }
    if (s === 2 && !agreed) e.agreed = "Please read and accept the booking terms.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function go(next: number) {
    if (next > step) {
      for (let s = step; s < next; s++) if (!validateStep(s)) return;
    }
    setSubmitError(null);
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function submit() {
    if (![0, 1, 2].every(validateStep)) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          homeId: pin?.homeId ?? null,
          lat: pin?.lat,
          lng: pin?.lng,
          plan,
          week,
          cutCount: plan === "prepaid" ? cutCount : 1,
          addons,
          agreed,
        }),
      });
      const data = (await res.json()) as { booking?: { code: string }; error?: string; field?: string };
      if (!res.ok || !data.booking) {
        setSubmitError(data.error ?? "Something went wrong. Please try again.");
        if (data.field === "week" || data.field === "cutCount") {
          // e.g. the last spot that week was just taken: show what's open now.
          await refreshAvail();
          setStep(1);
        } else if (data.field && data.field !== "agreed") {
          setStep(0);
        }
        return;
      }
      router.push(`/book/${data.booking.code}?new=1`);
    } catch {
      setSubmitError("Couldn't reach the booking system. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const err = (k: string) => (errors[k] ? <div className="err">{errors[k]}</div> : null);

  return (
    <div className="book-grid">
      <div className="panel">
        <div className="steps" role="tablist" aria-label="Booking steps">
          {STEPS.map((s, i) => (
            <button key={s} type="button" role="tab" aria-selected={step === i} className={step === i ? "on" : i < step ? "done" : ""} onClick={() => go(i)}>
              {i < step ? "✓ " : `${i + 1}  `}
              {s}
            </button>
          ))}
        </div>

        {step === 0 && (
          <div>
            <h2>Tell us about your property</h2>
            <div className="field">
              <span className="label">Property type</span>
              <div className="choice-row">
                {(["residential", "business"] as const).map((t) => (
                  <label key={t} className={`choice${form.customerType === t ? " on" : ""}`}>
                    <input type="radio" name="customerType" checked={form.customerType === t} onChange={() => set("customerType", t)} />
                    <b>{t === "residential" ? "Home" : "Business"}</b>
                    <small>
                      {t === "business"
                        ? `${money(prebookOnSale ? p.prebookBusiness : p.regularBusiness)} per cut`
                        : prebookOnSale
                          ? `Pre-booking: ${money(p.prebookResidentialFirst)} per cut, ${money(p.prebookLargeYard)} for a large yard`
                          : `${money(p.regularResidential)} per cut, ${money(p.regularResidential + p.largeYardExtra)} for a large yard`}
                    </small>
                  </label>
                ))}
              </div>
            </div>
            <div className={`field${errors.houseNumber ? " error" : ""}`} style={{ maxWidth: 320 }}>
              <label htmlFor="houseNumber">House number</label>
              <input id="houseNumber" type="text" autoComplete="off" value={form.houseNumber} onChange={(e) => set("houseNumber", e.target.value)} placeholder="e.g. 214" />
              <div className="hint">As shown on your home. One cut a week per house number.</div>
              {err("houseNumber")}
            </div>
            <div className="field">
              <span className="label">Are you the registered homeowner?</span>
              <div className="choice-row">
                {[true, false].map((v) => (
                  <label key={String(v)} className={`choice${form.isHomeowner === v ? " on" : ""}`}>
                    <input type="radio" name="isHomeowner" checked={form.isHomeowner === v} onChange={() => set("isHomeowner", v)} />
                    <b>{v ? "Yes" : "No"}</b>
                    <small>{v ? "The home is registered to me with Housing" : "It's registered to someone else, like a family member"}</small>
                  </label>
                ))}
              </div>
            </div>
            {!form.isHomeowner && (
              <div className={`field${errors.homeownerName ? " error" : ""}`}>
                <label htmlFor="homeownerName">Registered homeowner&apos;s name</label>
                <input id="homeownerName" type="text" value={form.homeownerName} onChange={(e) => set("homeownerName", e.target.value)} />
                <div className="hint">The person the home is registered to with Housing. We'll still contact you about this booking.</div>
                {err("homeownerName")}
              </div>
            )}
            <div className={`field${errors.pin ? " error" : ""}`}>
              <span className="label">Tap your house on the map</span>
              <div className="hint" style={{ marginTop: 0, marginBottom: 10 }}>
                This shows us exactly where to go. We pick your colour zone from it.
              </div>
              <HomePicker
                zones={avail.zones}
                value={pin}
                onChange={(p, z) => {
                  setPin(p);
                  if (z) set("zoneId", z.id);
                }}
              />
              {err("pin")}
              {pin && form.customerType === "residential" && (
                <div className={`callout${pin.yard === "large" ? " warn" : ""}`} style={{ marginTop: 10 }}>
                  <b>{pin.yard === "large" ? "Large yard." : "Standard yard."}</b>{" "}
                  {pin.yard === "large" ? "Your home has more yard than our standard village lots. " : ""}
                  {prebookOnSale ? `Cuts are ${money(cutPrice("residential", "prebook", { prices: p }, pin.yard))} while pre-booking lasts, then ` : "Cuts are "}
                  {money(cutPrice("residential", "one-time", { prices: p }, pin.yard))}.{" "}
                  We confirm the size on our first visit.{" "}
                  <a href="/#yards" target="_blank" rel="noopener">
                    What&apos;s the difference?
                  </a>
                </div>
              )}
            </div>
            <div className={`field${errors.zoneId ? " error" : ""}`}>
              <span className="label">Your colour zone</span>
              <div className="hint" style={{ marginTop: 0, marginBottom: 10 }}>
                {pin ? "Picked from your pin. Change it if it's wrong." : "Pick the area you live in, or tap your house above and we'll pick it."}{" "}
                <a href="/#area" target="_blank" rel="noopener">
                  Not sure? See the zone map
                </a>
              </div>
              <div className="zone-pick" role="radiogroup" aria-label="Colour zone">
                {avail.zones.filter((z) => showZones || !pin || !form.zoneId || z.id === form.zoneId).map((z) => (
                  <label key={z.id} className={form.zoneId === z.id ? "on" : ""}>
                    <input type="radio" name="zone" checked={form.zoneId === z.id} onChange={() => set("zoneId", z.id)} />
                    <i style={{ background: z.color }} aria-hidden="true" />
                    <span>
                      <b>{zoneLabel(z)}</b>
                      {z.description && <small>{z.description}</small>}
                    </span>
                  </label>
                ))}
              </div>
              {pin && form.zoneId && !showZones && (
                <button type="button" className="btn btn-line btn-sm" style={{ marginTop: 10 }} onClick={() => setShowZones(true)}>
                  Change zone
                </button>
              )}
              {err("zoneId")}
            </div>
            {form.customerType === "business" && (
              <div className={`field${errors.businessName ? " error" : ""}`}>
                <label htmlFor="businessName">Business name</label>
                <input id="businessName" type="text" value={form.businessName} onChange={(e) => set("businessName", e.target.value)} />
                {err("businessName")}
              </div>
            )}
            <div className="field">
              <span className="label">Dogs on the property?</span>
              <div className="choice-row">
                {[false, true].map((v) => (
                  <label key={String(v)} className={`choice${form.dogs === v ? " on" : ""}`}>
                    <input type="radio" name="dogs" checked={form.dogs === v} onChange={() => set("dogs", v)} />
                    <b>{v ? "Yes" : "No"}</b>
                    <small>{v ? "We'll ask you to keep them in on cut days" : "No dogs in the yard"}</small>
                  </label>
                ))}
              </div>
            </div>
            <div className="field">
              <label htmlFor="access">Gate or access (optional)</label>
              <input id="access" type="text" value={form.access} onChange={(e) => set("access", e.target.value)} placeholder="e.g. side gate, back yard is fenced, call first" />
            </div>
            <div className="field">
              <label htmlFor="directions">Directions or landmarks (optional)</label>
              <input id="directions" type="text" value={form.directions} onChange={(e) => set("directions", e.target.value)} placeholder="Helpful for rural homes, e.g. 2nd driveway past the school" />
            </div>
            <div className="row2">
              <div className={`field${errors.name ? " error" : ""}`}>
                <label htmlFor="name">Your name</label>
                <input id="name" type="text" autoComplete="name" value={form.name} onChange={(e) => set("name", e.target.value)} />
                {err("name")}
              </div>
              <div className={`field${errors.phone ? " error" : ""}`}>
                <label htmlFor="phone">Phone</label>
                <input id="phone" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="306-555-0123" />
                {err("phone")}
              </div>
            </div>
            <div className={`field${errors.email ? " error" : ""}`}>
              <label htmlFor="email">Email</label>
              <input id="email" type="email" autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
              <div className="hint">
                <b>Use the email you'll send your e-transfer from.</b> We match payments by amount and email.
              </div>
              {err("email")}
            </div>
            <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={(e) => set("website", e.target.value)} name="website" />
            <div className="actions">
              <span />
              <button type="button" className="btn btn-gold" onClick={() => go(1)}>
                Next: choose your week
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div>
            <h2>Choose your week</h2>
            <p className="note">
              You book a <b>week</b>, not a day. We plan our routes so homes close together are cut on the same day, then email you your exact day once that
              day&apos;s route is set.
            </p>

            {prebookOnSale ? (
              <div className="week-offer">
                <span className="badge green">
                  {avail.prebook.left} of {avail.prebook.cap} pre-booking spots left
                </span>
                <h3>Pre-booking: {avail.prebook.label}</h3>
                <p>
                  <b>{money(cutPrice(form.customerType, "prebook", { prices: p }, pin?.yard))} a cut.</b> Once these weeks are full, the price goes to{" "}
                  {money(cutPrice(form.customerType, "one-time", { prices: p }, pin?.yard))} and the next week opens for booking.
                </p>
              </div>
            ) : (
              <div className="callout" style={{ marginBottom: 14 }}>
                <b>Cuts are {money(cutPrice(form.customerType, "one-time", { prices: p }, pin?.yard))} each.</b> When a week fills up, the next one opens for booking.
              </div>
            )}

            {!isPrebook && (
              <>
                <div className="field">
                  <label htmlFor="plan">Booking type</label>
                  <select id="plan" value={regularPlan} onChange={(e) => setRegularPlan(e.target.value as "one-time" | "prepaid")}>
                    <option value="one-time">One-time cut</option>
                    <option value="prepaid">Recurring cuts - pay for several up front</option>
                  </select>
                  <div className="hint">
                    {plan === "one-time"
                      ? "One cut, one week. You can book again any time."
                      : "Pay for several cuts now. You pick the week for each one from your booking page as new weeks open."}
                  </div>
                </div>
                {plan === "prepaid" && (
                  <div className="field" style={{ maxWidth: 260 }}>
                    <label htmlFor="cutCount">How many cuts?</label>
                    <select id="cutCount" value={cutCount} onChange={(e) => setCutCount(Number(e.target.value))}>
                      {Array.from({ length: Math.max(0, avail.maxCutsPerBooking - 1) }, (_, i) => i + 2).map((n) => (
                        <option key={n} value={n}>
                          {n} cuts - {money(n * quote.creditValue)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            <div className={`field${errors.week ? " error" : ""}`}>
              <span className="label">{plan === "prepaid" ? "Week for your first cut" : "Your week"}</span>
              {avail.weeks.length === 0 ? (
                <p className="note">No weeks are open right now. Please email us and we&apos;ll help.</p>
              ) : (
                <div className="week-grid" role="radiogroup" aria-label="Weeks">
                  {avail.weeks.map((w) => {
                    const sel = week === w.week;
                    const filling = w.spots <= 6;
                    return (
                      <button
                        type="button"
                        key={w.week}
                        role="radio"
                        aria-checked={sel}
                        className={`week-btn ${sel ? "sel" : filling ? "filling" : "open"}`}
                        onClick={() => setWeek(w.week)}
                      >
                        <b>{w.label}</b>
                        <span>
                          {sel ? "Selected" : filling ? `${w.spots} left` : "Open"}, {money(cutPrice(form.customerType, w.prebook ? "prebook" : "one-time", { prices: p }, pin?.yard))}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {plan === "prepaid" && week && (
                <div className="hint">
                  Your other {cutCount - 1} prepaid cut{cutCount - 1 === 1 ? "" : "s"}: pick {cutCount - 1 === 1 ? "its week" : "their weeks"} from your booking page as new weeks open.
                </div>
              )}
            </div>
            {err("week")}
            {submitError && step === 1 && <div className="form-error">{submitError}</div>}
            <div className="actions">
              <button type="button" className="btn btn-line" onClick={() => go(0)}>
                Back
              </button>
              <button type="button" className="btn btn-gold" onClick={() => go(2)}>
                Next: add-ons and review
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <h2>Add-ons and review</h2>
            <div className="field">
              <span className="label">Add to every cut (optional)</span>
              <div className="choice-row">
                <label className={`choice${addons.trim ? " on" : ""}`}>
                  <input type="checkbox" checked={addons.trim} onChange={(e) => setAddons((a) => ({ ...a, trim: e.target.checked }))} />
                  <b>Trimming, {money(p.addonTrim)} a cut</b>
                  <small>Fence lines, buildings and tight spots</small>
                </label>
                <label className={`choice${addons.blow ? " on" : ""}`}>
                  <input type="checkbox" checked={addons.blow} onChange={(e) => setAddons((a) => ({ ...a, blow: e.target.checked }))} />
                  <b>Blowing, {money(p.addonBlow)} a cut</b>
                  <small>Clears clippings off driveways and walkways</small>
                </label>
              </div>
            </div>
            <div className="field">
              <label htmlFor="notes">Anything we should know? (optional)</label>
              <textarea id="notes" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Dogs, gate codes, areas to avoid..." />
            </div>

            <div className="terms" role="region" aria-label="Booking terms">
              <b>Before you book</b>
              <ul>
                <li>
                  <b>Your booking is held for a maximum of {avail.holdHours} hours</b> while we wait for your Interac e-transfer. If it isn&apos;t received in that
                  time, your spot is released to other customers.
                </li>
                <li>
                  Send exactly <b>{money(quote.total)}</b> to <b>{avail.etransferEmail}</b> from <b>{form.email || "the email you entered"}</b>, with your booking code in the message.
                </li>
                <li>Your booking is confirmed only after payment is received and matched. You&apos;ll get a confirmation email.</li>
                {plan === "prebook" && <li>The pre-booking price covers {avail.prebook.label}, up to {avail.prebook.cap} cuts, one a week per house number.</li>}
                {plan === "prepaid" && <li>Prepaid cuts are already paid for. Pick the week for each one from your booking page as new weeks open.</li>}
                <li>You book a week. We email you your exact day once that day&apos;s route is set.</li>
                {form.customerType === "residential" && (
                  <li>
                    Large yards cost more per cut. If your yard size turns out different, we update it for your future bookings. What you&apos;ve paid doesn&apos;t change.
                  </li>
                )}
                <li>If rain stops us, your cut moves to the next day (weekends included) and we email you. Paid cuts aren&apos;t lost to weather.</li>
                <li>Please keep gates unlocked, toys and garbage off the lawn, and pets secured on cut days.</li>
                <li>We save your home&apos;s location to plan our routes. We don&apos;t share it with anyone without your permission.</li>
              </ul>
            </div>
            <label className="agree">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>
                I understand my booking is held for {avail.holdHours} hours and is confirmed only once my e-transfer is received.
              </span>
            </label>
            {err("agreed")}
            {submitError && <div className="form-error">{submitError}</div>}
            <div className="actions">
              <button type="button" className="btn btn-line" onClick={() => go(1)}>
                Back
              </button>
              <button type="button" className="btn btn-gold" onClick={submit} disabled={submitting}>
                {submitting ? "Saving..." : `Hold my booking for ${money(quote.total)}`}
              </button>
            </div>
          </div>
        )}
      </div>

      <aside className="summary" aria-live="polite">
        <h3>Your booking</h3>
        <div className="line">
          <span>Booking</span>
          <span>{plan === "prebook" ? "Pre-booking" : plan === "prepaid" ? "Recurring (prepaid)" : "One-time cut"}</span>
        </div>
        {form.houseNumber && (
          <div className="line">
            <span>House #</span>
            <span>{form.houseNumber}</span>
          </div>
        )}
        {(form.isHomeowner ? form.name : form.homeownerName) && (
          <div className="line">
            <span>Registered homeowner</span>
            <span>{form.isHomeowner ? form.name : form.homeownerName}</span>
          </div>
        )}
        {pin && form.customerType === "residential" && (
          <div className="line">
            <span>Yard</span>
            <span>{pin.yard === "large" ? "Large" : "Standard"}</span>
          </div>
        )}
        {zone && (
          <div className="line">
            <span>Zone</span>
            <span>
              <i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: zone.color, marginRight: 6 }} />
              {zone.code}
            </span>
          </div>
        )}
        {quote.cuts.map((c) => (
          <div className="line" key={c.date}>
            <span>
              Week of {weekLabel(c.date)}
              {c.priceTier === "first" && <span className="tier">deal</span>}
            </span>
            <span>{money(c.total)}</span>
          </div>
        ))}
        {quote.credits > 0 && (
          <div className="line">
            <span>
              {quote.credits} prepaid cut{quote.credits === 1 ? "" : "s"}
              <small style={{ display: "block", opacity: 0.8 }}>You pick the weeks later</small>
            </span>
            <span>{money(quote.credits * quote.creditValue)}</span>
          </div>
        )}
        {!week && <p className="empty" style={{ marginTop: 12 }}>No week picked yet.</p>}
        {quote.addonTotal > 0 && (
          <div className="line">
            <span>Includes add-ons</span>
            <span>{money(quote.addonTotal)}</span>
          </div>
        )}
        <div className="total">
          <span>Total</span>
          <b>{money(quote.total)}</b>
        </div>
        <p className="note" style={{ color: "#a9b8a5", marginTop: 14, marginBottom: 0 }}>
          You pay by Interac e-transfer after you hold your booking.
        </p>
      </aside>
    </div>
  );
}
