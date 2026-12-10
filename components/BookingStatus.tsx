"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { money, prettyDate, prettyDateTime, weekLabel } from "@/lib/pricing";
import type { PublicBooking } from "@/lib/types";

function remaining(iso: string | null, now: number) {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return "0:00:00";
  const h = Math.floor(ms / 3600_000);
  const m = Math.floor((ms % 3600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard unavailable */
        }
      }}
    >
      {done ? "Copied" : "Copy"}
    </button>
  );
}

export function BookingStatus({ initial, isNew }: { initial: PublicBooking; isNew: boolean }) {
  const [b, setB] = useState(initial);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  // Refresh every 30 seconds while waiting for payment so the page flips to "confirmed" on its own.
  useEffect(() => {
    if (b.status !== "pending") return;
    const poll = setInterval(async () => {
      const res = await fetch(`/api/bookings/${b.code}`, { cache: "no-store" });
      if (res.ok) setB((await res.json()).booking);
    }, 30_000);
    return () => clearInterval(poll);
  }, [b.code, b.status]);

  const [weeks, setWeeks] = useState<{ week: string; label: string; spots: number }[] | null>(null);
  const [pick, setPick] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Weeks open for a prepaid cut.
  useEffect(() => {
    if (!b.canSchedule) return;
    fetch(`/api/bookings/${b.code}?weeks=1`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setWeeks(d.weeks))
      .catch(() => {});
  }, [b.code, b.canSchedule, b.credits]);

  async function bookWeek() {
    if (!pick) return;
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/bookings/${b.code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "schedule", week: pick }) });
      const d = await res.json();
      if (!res.ok) setMsg({ ok: false, text: d.error ?? "Couldn't book that week. Please try another." });
      else {
        setB(d.booking);
        setMsg({ ok: true, text: `Booked: week of ${weekLabel(pick)}. We'll email you your exact day once the route is set.` });
        setPick("");
      }
    } catch {
      setMsg({ ok: false, text: "Couldn't reach the booking system. Please try again." });
    } finally {
      setSaving(false);
    }
  }

  const left = remaining(b.holdExpiresAt, now);
  const expiredNow = b.status === "pending" && left === "0:00:00";
  const status = expiredNow ? "expired" : b.status;

  return (
    <div>
      <div className={`status-hero ${status}`}>
        {status === "pending" && (
          <>
            <p className="kicker">
              {isNew ? "Booking on hold" : "Waiting for payment"}
            </p>
            <h1 style={{ fontSize: "2rem" }}>Send your e-transfer to secure your booking</h1>
            <div className="countdown" aria-live="off" suppressHydrationWarning>
              {left}
            </div>
            <p style={{ margin: "6px 0 0" }}>Time left on your hold. It ends {b.holdExpiresAt ? prettyDateTime(b.holdExpiresAt) : ""}</p>
          </>
        )}
        {status === "confirmed" && (
          <>
            <p className="kicker">
              Payment received
            </p>
            <h1 style={{ fontSize: "2rem" }}>You're booked</h1>
            <p style={{ margin: 0 }}>
              {b.queued
                ? "You're on the list for week 2 onward. We'll email you your week as soon as the regular season opens."
                : "Your cuts are confirmed. We'll email you your exact day once each week's route is set. Thank you for supporting a local Indigenous-owned business."}
            </p>
          </>
        )}
        {status === "expired" && (
          <>
            <h1 style={{ fontSize: "2rem" }}>This hold has ended</h1>
            <p>
              We didn&apos;t receive an e-transfer within {b.holdHours} hours, so this spot was released. If you already sent payment, email us with code <b>{b.code}</b>.
            </p>
            <Link className="btn btn-gold" href="/book">
              Book again
            </Link>
          </>
        )}
        {status === "cancelled" && (
          <>
            <h1 style={{ fontSize: "2rem" }}>This booking was cancelled</h1>
            <Link className="btn btn-gold" href="/book">
              Make a new booking
            </Link>
          </>
        )}
      </div>

      {status === "pending" && (
        <div className="panel" style={{ marginBottom: 22 }}>
          <h2 style={{ fontSize: "1.5rem" }}>How to pay</h2>
          <p>Send an Interac e-transfer from your online banking with these details:</p>
          <div className="pay-box">
            <div className="k">Send to</div>
            <div className="v">{b.etransferEmail}</div>
            <div className="c">
              <CopyButton text={b.etransferEmail} />
            </div>
            <div className="k">Exact amount</div>
            <div className="v">{money(b.total)}</div>
            <div className="c">
              <CopyButton text={b.total.toFixed(2)} />
            </div>
            <div className="k">Message</div>
            <div className="v">{b.code}</div>
            <div className="c">
              <CopyButton text={b.code} />
            </div>
          </div>
          <div className="callout warn" style={{ marginTop: 16 }}>
            Send it from the email you booked with and include the code <b>{b.code}</b> in the message, so we can match your payment quickly. Bookings are held
            for a maximum of {b.holdHours} hours. This page updates by itself once your payment is confirmed.
          </div>
        </div>
      )}

      <div className="panel">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "baseline" }}>
          <h2 style={{ fontSize: "1.5rem", margin: 0 }}>Booking {b.code}</h2>
          <span className="note">
            {b.customerType === "business" ? "Business" : "Home"}, house #{b.houseNumberDisplay}
            {b.prebooked && <span className="badge green" style={{ marginLeft: 8 }}>Pre-booked</span>}
            {b.loyalty && <span className="badge blue" style={{ marginLeft: 8 }}>Loyalty</span>}
            {b.customerType === "residential" && <span className="badge" style={{ marginLeft: 8 }}>{b.yard === "large" ? "Large yard" : "Standard yard"}</span>}
          </span>
        </div>
        <table className="cuts" style={{ marginTop: 14 }}>
          <thead>
            <tr>
              <th>Week and day</th>
              <th>Price</th>
            </tr>
          </thead>
          <tbody>
            {b.cuts.map((c) => (
              <tr key={c.date}>
                <td>
                  {c.serviceDate ? (
                    <>
                      <b>{prettyDate(c.serviceDate, { year: "numeric", weekday: "long", month: "long" })}</b>
                      <span className="badge green" style={{ marginLeft: 8, fontSize: "0.65rem" }}>
                        {c.status === "done" ? "cut" : "confirmed day"}
                      </span>
                    </>
                  ) : (
                    <>
                      Week of {weekLabel(c.date, { year: true })}
                      <div className="hint" style={{ margin: 0 }}>
                        We&apos;ll email you your exact day once that day&apos;s route is set.
                      </div>
                    </>
                  )}
                  {c.priceTier === "first" && (
                    <span className="badge" style={{ marginLeft: 8, fontSize: "0.65rem" }}>
                      pre-book price
                    </span>
                  )}
                </td>
                <td>{c.priceTier === "prepaid" ? "Prepaid $0" : money(c.total)}</td>
              </tr>
            ))}
            {b.credits > 0 && (
              <tr>
                <td>
                  <b>
                    {b.credits} prepaid cut{b.credits === 1 ? "" : "s"}
                  </b>{" "}
                  - {b.queued ? "scheduled from week 2 once the regular season opens" : `you pick ${b.credits === 1 ? "its week" : "their weeks"}${b.prebooked ? " (any week after the opening week)" : ""}`}
                </td>
                <td>Paid</td>
              </tr>
            )}
            <tr>
              <td>
                <b>Total</b>
                {(b.addons.trim || b.addons.blow) && (
                  <span className="note">, includes {[b.addons.trim && "trimming", b.addons.blow && "blowing"].filter(Boolean).join(" & ")}</span>
                )}
              </td>
              <td>
                <b>{money(b.total)}</b>
              </td>
            </tr>
          </tbody>
        </table>
        {b.status === "confirmed" && b.credits > 0 && !b.queued && (
          <div className="week-offer" style={{ marginTop: 18 }}>
            <h3>Book your next prepaid cut</h3>
            {!b.canSchedule ? (
              <p>The weeks after the opening week aren&apos;t open yet. We&apos;ll email you as soon as you can pick your week.</p>
            ) : !weeks ? (
              <p>Loading weeks...</p>
            ) : (
              <>
                <p>It&apos;s already paid for, so it shows as $0. Pick a week:</p>
                <div className="week-grid" role="radiogroup" aria-label="Weeks">
                  {weeks
                    .filter((w) => !b.cuts.some((c) => c.date === w.week))
                    .map((w) => {
                      const state = w.spots <= 0 ? "full" : w.spots <= 6 ? "filling" : "open";
                      return (
                        <button
                          type="button"
                          key={w.week}
                          role="radio"
                          aria-checked={pick === w.week}
                          className={`week-btn ${pick === w.week ? "sel" : state}`}
                          disabled={state === "full"}
                          onClick={() => setPick(w.week)}
                        >
                          <b>{w.label}</b>
                          <span>{state === "full" ? "Full" : pick === w.week ? "Selected" : state === "filling" ? `${w.spots} left` : "Open"}</span>
                        </button>
                      );
                    })}
                </div>
                <button type="button" className="btn btn-gold" style={{ marginTop: 12 }} disabled={!pick || saving} onClick={bookWeek}>
                  {saving ? "Booking..." : pick ? `Book the week of ${weekLabel(pick)}` : "Pick a week"}
                </button>
              </>
            )}
            {msg && <div className={msg.ok ? "callout ok" : "form-error"} style={{ marginTop: 10 }}>{msg.text}</div>}
          </div>
        )}
        <p className="note" style={{ marginTop: 16, marginBottom: 0 }}>
          Save this page or your email to check your booking later. Questions? Email {b.etransferEmail} with your code.
        </p>
      </div>
    </div>
  );
}
