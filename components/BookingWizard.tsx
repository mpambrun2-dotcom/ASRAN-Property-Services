"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Availability } from "@/lib/bookings";
import { money } from "@/lib/pricing";
import type { Settings } from "@/lib/config";
import type { BookingKind, CustomerType } from "@/lib/types";
import { quote as seasonQuote, weekLabel } from "@/lib/season";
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
  const [weeks, setWeeks] = useState<string[]>([]);
  const [prepaidCount, setPrepaidCount] = useState(1);
  const [acceptRegular, setAcceptRegular] = useState(false);
  const [alreadyPrebooked, setAlreadyPrebooked] = useState(false);
  const [addons, setAddons] = useState({ trim: false, blow: false });
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const p = avail.prices;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Refresh availability, and check whether this house number has already pre-booked.
  useEffect(() => {
    const house = form.houseNumber.trim();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/availability${house ? `?house=${encodeURIComponent(house)}` : ""}`, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as Availability & { alreadyPrebooked: boolean };
          setAvail(data);
          setAlreadyPrebooked(!!data.alreadyPrebooked);
        }
      } catch {
        /* keep last known */
      }
    }, 500);
    return () => clearTimeout(t);
  }, [form.houseNumber]);

  const kind: BookingKind =
    form.customerType === "business"
      ? avail.mode === "waitlist"
        ? "waitlist"
        : "business"
      : avail.mode === "prebook"
        ? "prebook"
        : avail.mode === "waitlist"
          ? "waitlist"
          : "regular";
  const chosenWeeks = kind === "prebook" ? [avail.week1] : kind === "waitlist" ? [] : weeks;
  const quote = useMemo(
    () => seasonQuote({ kind, customerType: form.customerType, weeks: chosenWeeks, prepaidCount, addons }, { prices: p } as Settings),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kind, form.customerType, chosenWeeks.join(","), prepaidCount, addons, p],
  );
  const zone = avail.zones.find((z) => z.id === form.zoneId) ?? null;
  const pickWeek = (w: string) =>
    setWeeks((ws) => (kind === "business" ? (ws.includes(w) ? ws.filter((x) => x !== w) : [...ws, w].sort()) : ws[0] === w ? [] : [w]));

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
      if (kind === "prebook" && alreadyPrebooked) e.weeks = "This house number has already pre-booked.";
      if (kind === "waitlist" && !acceptRegular) e.weeks = `Please confirm you want to continue at ${money(p.regularResidential)} a cut.`;
      if ((kind === "regular" || kind === "business") && weeks.length === 0) e.weeks = "Choose a week.";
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
        body: JSON.stringify({ ...form, homeId: pin?.homeId ?? null, lat: pin?.lat, lng: pin?.lng, weeks: chosenWeeks, prepaidCount, acceptRegularPrice: acceptRegular, addons, agreed }),
      });
      const data = (await res.json()) as { booking?: { code: string }; error?: string; field?: string };
      if (!res.ok || !data.booking) {
        setSubmitError(data.error ?? "Something went wrong. Please try again.");
        if (data.field === "weeks" || data.field === "acceptRegularPrice") {
          const fresh = await fetch("/api/availability", { cache: "no-store" });
          if (fresh.ok) setAvail(await fresh.json());
          setStep(1);
        } else if (data.field && data.field !== "agreed" && data.field !== "weeks" && data.field !== "acceptRegularPrice") {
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
                        ? `${money(p.regularBusiness)} per cut`
                        : avail.mode === "prebook"
                          ? `${money(p.prebookResidentialFirst * p.prebookResidentialFirstCount)} for your first ${p.prebookResidentialFirstCount} cuts`
                          : `${money(p.regularResidential)} per cut`}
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
                      <b>
                        {z.code}: {z.name}
                      </b>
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
                Next: your week
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div>
            {kind === "prebook" && (
              <div>
                <h2>Pre-book week 1</h2>
                <div className="callout" style={{ marginBottom: 14 }}>
                  <b>
                    {money(p.prebookResidentialFirst * p.prebookResidentialFirstCount)} for your first {p.prebookResidentialFirstCount} cuts
                  </b>{" "}
                  ({money(p.prebookResidentialFirst)} each). Cut 1 is in <b>week 1, {avail.week1Label}</b>. After week 1 you pick the week for cut 2 from your booking
                  page. It&apos;s already paid. Only {avail.homeCap} homes get this price: <b>{avail.homesLeft} left</b>.
                </div>
                <p className="note">
                  We email you your exact day once that day&apos;s route is set. You don&apos;t pick a day: we group homes that are close together so we can cut more
                  lawns.
                </p>
              </div>
            )}
            {kind === "waitlist" && (
              <div>
                <h2>Pre-booking is full</h2>
                <div className="callout warn" style={{ marginBottom: 14 }}>
                  All {avail.homeCap} pre-booking spots are taken. <b>Cuts are now {money(form.customerType === "business" ? p.regularBusiness : p.regularResidential)}.</b> Do you want to
                  continue?
                </div>
                <label className={`choice${acceptRegular ? " on" : ""}`} style={{ maxWidth: 520 }}>
                  <input type="checkbox" checked={acceptRegular} onChange={(e) => setAcceptRegular(e.target.checked)} />
                  <b>Yes, book my cut at {money(form.customerType === "business" ? p.regularBusiness : p.regularResidential)}</b>
                  <small>Once your e-transfer is in, you&apos;re on the list for week 2 onward. We place you as soon as the regular season opens.</small>
                </label>
              </div>
            )}
            {(kind === "regular" || kind === "business") && (
              <div>
                <h2>{kind === "business" ? "Choose your weeks" : "Choose your week"}</h2>
                {kind === "regular" && (
                  <div className="field" style={{ maxWidth: 420 }}>
                    <label htmlFor="plan">How do you want to pay?</label>
                    <select id="plan" value={prepaidCount > 1 ? "prepaid" : "once"} onChange={(e) => setPrepaidCount(e.target.value === "prepaid" ? Math.max(2, prepaidCount) : 1)}>
                      <option value="once">One-time cut ({money(p.regularResidential)})</option>
                      <option value="prepaid">Recurring: prepay several cuts</option>
                    </select>
                  </div>
                )}
                {kind === "regular" && prepaidCount > 1 && (
                  <div className="field" style={{ maxWidth: 420 }}>
                    <label htmlFor="count">How many cuts?</label>
                    <select id="count" value={prepaidCount} onChange={(e) => setPrepaidCount(Number(e.target.value))}>
                      {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
                        <option key={n} value={n}>
                          {n} cuts ({money(n * p.regularResidential)})
                        </option>
                      ))}
                    </select>
                    <div className="hint">Pick the week for your first cut now. Choose the week for each of the others from your booking page whenever you want them.</div>
                  </div>
                )}
                <p className="note">
                  {kind === "business" ? "Tap each week you want a cut." : prepaidCount > 1 ? "Pick the week for your first cut." : "Pick the week you want your cut."} We
                  email you your exact day once that day&apos;s route is set.
                </p>
                {avail.weeks.length === 0 ? (
                  <p className="empty">No weeks are open right now. Please check back soon.</p>
                ) : (
                  <div className="week-grid" role="group" aria-label="Weeks">
                    {avail.weeks.map((w) => {
                      const on = weeks.includes(w.monday);
                      const full = w.left <= 0;
                      return (
                        <button key={w.monday} type="button" className={`week-card${on ? " on" : ""}`} disabled={full && !on} aria-pressed={on} onClick={() => pickWeek(w.monday)}>
                          <b>{w.label}</b>
                          <small>{full ? "Full" : w.left <= 10 ? `${w.left} spots left` : "Open"}</small>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {err("weeks")}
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
                  your spot is released to other customers.
                </li>
                <li>
                  Send exactly <b>{money(quote.total)}</b> to <b>{avail.etransferEmail}</b> from <b>{form.email || "the email you entered"}</b>, with your booking code in the message.
                </li>
                <li>Your booking is confirmed only after payment is received and matched. You&apos;ll get a confirmation email.</li>
                <li>You book a week. We email you your exact day once that day&apos;s route is set, or by 6 PM the evening before at the latest.</li>
                {kind === "prebook" && (
                  <li>
                    The pre-booking price is for {avail.homeCap} homes, one package per house number: {p.prebookResidentialFirstCount} cuts at {money(p.prebookResidentialFirst)}, paid up front.
                  </li>
                )}
                <li>If rain or a storm stops us, everything moves over one day and we email you your new day. Paid cuts aren&apos;t lost to weather.</li>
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
                {submitting ? "Saving..." : `Hold my spot for ${money(quote.total)}`}
              </button>
            </div>
          </div>
        )}
      </div>

      <aside className="summary" aria-live="polite">
        <h3>Your booking</h3>
        <div className="line">
          <span>Booking</span>
          <span>{kind === "prebook" ? "Pre-booking" : kind === "waitlist" ? "Week 2 onward" : kind === "business" ? "Business" : prepaidCount > 1 ? "Prepaid cuts" : "One-time cut"}</span>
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
            No week picked yet.
          </p>
        ) : (
          quote.cuts.map((c, i) => (
            <div className="line" key={i}>
              <span>
                {c.date ? `Week of ${weekLabel(c.date)}` : kind === "waitlist" ? "Week 2 or later" : "Pick week later"}
                {c.prepaid && <span className="tier">prepaid</span>}
              </span>
              <span>{money(c.total)}</span>
            </div>
          ))
        )}
        <div className="total">
          <span>Total</span>
          <b>{money(quote.total)}</b>
        </div>
        <p className="note" style={{ color: "#a9b8a5", marginTop: 14, marginBottom: 0 }}>
          You pay by Interac e-transfer after you hold your spot.
        </p>
      </aside>
    </div>
  );
}
