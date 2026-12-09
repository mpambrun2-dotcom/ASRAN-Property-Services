"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Availability } from "@/lib/bookings";
import { buildQuote, money, prettyDate } from "@/lib/pricing";
import type { Settings } from "@/lib/config";
import type { CustomerType } from "@/lib/types";
import { BookingCalendar } from "./BookingCalendar";

type Form = {
  customerType: CustomerType;
  houseNumber: string;
  area: string;
  directions: string;
  name: string;
  businessName: string;
  email: string;
  phone: string;
  notes: string;
  website: string; // honeypot
};

const STEPS = ["Your property", "Choose dates", "Add-ons & review"];
const AREAS = ["Onion Lake village", "Rural / acreage", "Business / community property", "Other (we'll confirm)"];

export function BookingWizard({ initial }: { initial: Availability }) {
  const router = useRouter();
  const [avail, setAvail] = useState(initial);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>({
    customerType: "residential",
    houseNumber: "",
    area: AREAS[0],
    directions: "",
    name: "",
    businessName: "",
    email: "",
    phone: "",
    notes: "",
    website: "",
  });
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

  function validateStep(s: number): boolean {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (!form.houseNumber.trim()) e.houseNumber = "Enter your house number.";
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
        body: JSON.stringify({ ...form, dates, addons, agreed }),
      });
      const data = (await res.json()) as { booking?: { code: string }; error?: string; field?: string };
      if (!res.ok || !data.booking) {
        setSubmitError(data.error ?? "Something went wrong. Please try again.");
        if (data.field === "dates") {
          const fresh = await fetch("/api/availability", { cache: "no-store" });
          if (fresh.ok) setAvail(await fresh.json());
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
              {i < step ? "✓ " : `${i + 1}. `}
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
            <div className="row2">
              <div className={`field${errors.houseNumber ? " error" : ""}`}>
                <label htmlFor="houseNumber">House number</label>
                <input id="houseNumber" type="text" autoComplete="off" value={form.houseNumber} onChange={(e) => set("houseNumber", e.target.value)} placeholder="e.g. 214" />
                <div className="hint">As shown on your home. One booking deal per house number.</div>
                {err("houseNumber")}
              </div>
              <div className="field">
                <label htmlFor="area">Area</label>
                <select id="area" value={form.area} onChange={(e) => set("area", e.target.value)}>
                  {AREAS.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </div>
            </div>
            {form.customerType === "business" && (
              <div className={`field${errors.businessName ? " error" : ""}`}>
                <label htmlFor="businessName">Business name</label>
                <input id="businessName" type="text" value={form.businessName} onChange={(e) => set("businessName", e.target.value)} />
                {err("businessName")}
              </div>
            )}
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
                Next: choose dates →
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div>
            <h2>Choose your cut days</h2>
            <p className="note">
              Tap each day you want a cut, or tap your first day and use <b>Repeat weekly</b>.
              {!avail.openingDay && " Opening day hasn't been announced yet. If it lands after a day you picked, we'll contact you to move that cut."}
            </p>
            <BookingCalendar availability={avail} selected={dates} onChange={setDates} />
            {err("dates")}
            {submitError && step === 1 && <div className="form-error">{submitError}</div>}
            <div className="actions">
              <button type="button" className="btn btn-line" onClick={() => go(0)}>
                ← Back
              </button>
              <button type="button" className="btn btn-gold" onClick={() => go(2)}>
                Next: add-ons & review →
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <h2>Add-ons & review</h2>
            <div className="field">
              <span className="label">Add to every cut (optional)</span>
              <div className="choice-row">
                <label className={`choice${addons.trim ? " on" : ""}`}>
                  <input type="checkbox" checked={addons.trim} onChange={(e) => setAddons((a) => ({ ...a, trim: e.target.checked }))} />
                  <b>Trimming +{money(p.addonTrim)}</b>
                  <small>Fence lines, buildings & obstacles</small>
                </label>
                <label className={`choice${addons.blow ? " on" : ""}`}>
                  <input type="checkbox" checked={addons.blow} onChange={(e) => setAddons((a) => ({ ...a, blow: e.target.checked }))} />
                  <b>Blowing +{money(p.addonBlow)}</b>
                  <small>Clippings off driveways & walkways</small>
                </label>
              </div>
            </div>
            <div className="field">
              <label htmlFor="notes">Anything we should know? (optional)</label>
              <textarea id="notes" rows={3} value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Dogs, gate codes, areas to avoid..." />
            </div>

            <div className="terms" role="region" aria-label="Booking terms">
              <b>Booking terms: please read</b>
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
                <li>Please keep gates unlocked and pets secured on cut days.</li>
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
                ← Back
              </button>
              <button type="button" className="btn btn-gold" onClick={submit} disabled={submitting}>
                {submitting ? "Saving..." : full ? "Join the waitlist" : `Hold my dates · ${money(quote.total)}`}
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
          <span style={{ fontSize: "1rem", fontFamily: "var(--sans)", color: "var(--cream-200)" }}>Total</span>
          <span>{money(quote.total)}</span>
        </div>
        {form.customerType === "residential" && avail.phase === "prebook" && firstCutsLeft !== null && firstCutsLeft < p.prebookResidentialFirstCount && (
          <p className="note" style={{ color: "var(--gold-300)", marginTop: 10 }}>
            This house number already used {p.prebookResidentialFirstCount - firstCutsLeft} of its {money(p.prebookResidentialFirst)} cuts.
          </p>
        )}
        <p className="note" style={{ color: "#a9b9a9", marginTop: 12, marginBottom: 0 }}>
          Pay by Interac e-transfer after you hold your dates. {avail.homesLeft} of {avail.homeCap} home spots left.
        </p>
      </aside>
    </div>
  );
}
