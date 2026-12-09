"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Availability } from "@/lib/bookings";
import { buildQuote, money, prettyDate } from "@/lib/pricing";
import type { Settings } from "@/lib/config";
import type { CustomerType } from "@/lib/types";
import { zoneLabel } from "@/lib/zones";
import { BookingCalendar } from "./BookingCalendar";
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

const STEPS = ["Your property", "Cut days", "Add-ons and review"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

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
  const [dates, setDates] = useState<string[]>([]);
  const [addons, setAddons] = useState({ trim: false, blow: false });
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [firstCutsLeft, setFirstCutsLeft] = useState<number | null>(null);

  const p = avail.prices;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Check how many $40 cuts this house number still has (it may have booked before).
  useEffect(() => {
    const house = form.houseNumber.trim();
    if (!house || form.customerType !== "residential") {
      setFirstCutsLeft(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/availability?house=${encodeURIComponent(house)}`, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as Availability & { firstCutsLeft: number | null };
          setAvail(data);
          setFirstCutsLeft(data.firstCutsLeft);
        }
      } catch {
        /* keep last known */
      }
    }, 500);
    return () => clearTimeout(t);
  }, [form.houseNumber, form.customerType]);

  const quote = useMemo(
    () =>
      buildQuote(
        {
          customerType: form.customerType,
          dates,
          addons,
          firstCutsAlreadyUsed: firstCutsLeft === null ? 0 : p.prebookResidentialFirstCount - firstCutsLeft,
          phase: avail.phase,
        },
        { prices: p } as Settings,
      ),
    [form.customerType, dates, addons, firstCutsLeft, p, avail.phase],
  );

  const full = avail.homesLeft <= 0;
  const zone = avail.zones.find((z) => z.id === form.zoneId) ?? null;
  const calendarAvail = useMemo(
    () => ({
      ...avail,
      allowedDays: zone ? (zone.day === null ? avail.operatingDays : [zone.day]) : avail.operatingDays,
      spots: zone && avail.zoneSpots ? avail.zoneSpots[zone.id] ?? {} : null,
    }),
    [avail, zone],
  );
  // If the customer changes zone, drop dates that no longer fit.
  useEffect(() => {
    if (!zone || zone.day === null) return;
    setDates((ds) => ds.filter((d) => new Date(`${d}T12:00:00Z`).getUTCDay() === zone.day));
  }, [zone]);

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
    if (s === 1 && dates.length === 0) e.dates = "Choose at least one cut day.";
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
        body: JSON.stringify({ ...form, homeId: pin?.homeId ?? null, lat: pin?.lat, lng: pin?.lng, dates, addons, agreed }),
      });
      const data = (await res.json()) as { booking?: { code: string }; error?: string; field?: string };
      if (!res.ok || !data.booking) {
        setSubmitError(data.error ?? "Something went wrong. Please try again.");
        if (data.field === "dates") {
          const fresh = await fetch("/api/availability", { cache: "no-store" });
          if (fresh.ok) setAvail(await fresh.json());
          setStep(1);
        } else if (data.field && data.field !== "agreed" && data.field !== "dates") {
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

        {full && (
          <div className="callout warn" style={{ marginBottom: 20 }}>
            <b>All {avail.homeCap} home spots are booked.</b> You can still send this form to join the <b>waitlist</b>. Don't send payment. We'll email you if a
            spot opens. Homes already booked this season can still add more cuts.
          </div>
        )}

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
                      {avail.phase === "prebook"
                        ? t === "residential"
                          ? `First ${p.prebookResidentialFirstCount} cuts ${money(p.prebookResidentialFirst)} each`
                          : `${money(p.prebookBusiness)} per cut`
                        : t === "residential"
                          ? `${money(p.regularResidential)} per cut`
                          : `${money(p.regularBusiness)} per cut`}
                    </small>
                  </label>
                ))}
              </div>
            </div>
            <div className={`field${errors.houseNumber ? " error" : ""}`} style={{ maxWidth: 320 }}>
              <label htmlFor="houseNumber">House number</label>
              <input id="houseNumber" type="text" autoComplete="off" value={form.houseNumber} onChange={(e) => set("houseNumber", e.target.value)} placeholder="e.g. 214" />
              <div className="hint">As shown on your home. One booking deal per house number.</div>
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
                      <small>{z.day === null ? "By appointment" : `${DAY_NAMES[z.day]}s`}</small>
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
                Next: choose dates
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div>
            <h2>Choose your cut days</h2>
            {zone && zone.day !== null && (
              <div className="callout" style={{ marginBottom: 14 }}>
                <b>{zoneLabel(zone)}</b> is usually cut on <b>{DAY_NAMES[zone.day]}s</b>. Each day you pick books your cut for that week. We sometimes move a cut to
                another day in the same week to keep our routes full, and <b>we&apos;ll email you by 6 PM the evening before</b> we come.
              </div>
            )}
            <p className="note">
              Tap each day you want a cut, or tap your first day and use <b>Repeat weekly</b>.
              {!avail.openingDay && " Opening day hasn't been announced yet. If it lands after a day you picked, we'll contact you to move that cut."}
            </p>
            <BookingCalendar availability={calendarAvail} selected={dates} onChange={setDates} />
            {err("dates")}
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
                  <b>Your booking is held for a maximum of {avail.holdHours} hours</b> while we wait for your Interac e-transfer. If it isn't received in that time,
                  your dates are released to other customers.
                </li>
                <li>
                  Send exactly <b>{money(quote.total)}</b> to <b>{avail.etransferEmail}</b> from <b>{form.email || "the email you entered"}</b>, with your booking code in the message.
                </li>
                <li>Your dates are confirmed only after payment is received and matched. You'll get a confirmation email.</li>
                <li>
                  The {money(p.prebookResidentialFirst)} pre-booking price applies to the first {p.prebookResidentialFirstCount} cuts per house number, booked before 7:00 AM on opening day.
                </li>
                <li>If weather delays a cut, we'll move it to the next available day. Paid cuts aren't lost to weather.</li>
                <li>Your cut day may move to another day in the same week. We&apos;ll always email you by 6 PM the evening before we come.</li>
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
                {submitting ? "Saving..." : full ? "Join the waitlist" : `Hold my dates for ${money(quote.total)}`}
              </button>
            </div>
          </div>
        )}
      </div>

      <aside className="summary" aria-live="polite">
        <h3>Your booking</h3>
        <div className="line">
          <span>Pricing</span>
          <span>{avail.phase === "prebook" ? "Pre-booking" : "In-season"}</span>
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
        {zone && (
          <div className="line">
            <span>Zone</span>
            <span>
              <i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: zone.color, marginRight: 6 }} />
              {zone.code}
            </span>
          </div>
        )}
        {quote.cuts.length === 0 ? (
          <p className="empty" style={{ marginTop: 12 }}>
            No dates picked yet.
          </p>
        ) : (
          quote.cuts.map((c) => (
            <div className="line" key={c.date}>
              <span>
                {prettyDate(c.date)}
                {c.priceTier === "first" && <span className="tier">deal</span>}
              </span>
              <span>{money(c.total)}</span>
            </div>
          ))
        )}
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
        {form.customerType === "residential" && avail.phase === "prebook" && firstCutsLeft !== null && firstCutsLeft < p.prebookResidentialFirstCount && (
          <p className="note" style={{ color: "var(--straw)", marginTop: 10 }}>
            This house number already used {p.prebookResidentialFirstCount - firstCutsLeft} of its {money(p.prebookResidentialFirst)} cuts.
          </p>
        )}
        <p className="note" style={{ color: "#a9b8a5", marginTop: 14, marginBottom: 0 }}>
          You pay by Interac e-transfer after you hold your dates.
        </p>
      </aside>
    </div>
  );
}
