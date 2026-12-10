"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { money, prettyDate, prettyDateTime } from "@/lib/pricing";
import type { PublicBooking } from "@/lib/types";
import { weekLabel } from "@/lib/season";

/** A prepaid cut without a week yet: the customer picks one. */
function PickWeek({ code, cutIndex, paid, onBooked }: { code: string; cutIndex: number; paid: boolean; onBooked: (b: PublicBooking) => void }) {
  const [weeks, setWeeks] = useState<{ monday: string; label: string }[] | null>(null);
  const [week, setWeek] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!paid) return;
    fetch(`/api/bookings/${code}/schedule`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { weeks?: { monday: string; label: string }[] }) => setWeeks(d.weeks ?? []))
      .catch(() => setWeeks([]));
  }, [code, paid]);
  if (!paid)
    return (
      <>
        <b>Prepaid cut</b>
        <div className="hint" style={{ margin: 0 }}>
          Once your payment is confirmed, pick a week for this cut here.
        </div>
      </>
    );
  async function book() {
    if (!week) return setMsg("Pick a week first.");
    setBusy(true);
    setMsg(null);
    const res = await fetch(`/api/bookings/${code}/schedule`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cutIndex, week }) });
    const d = (await res.json()) as { booking?: PublicBooking; error?: string };
    setBusy(false);
    if (d.booking) onBooked(d.booking);
    else setMsg(d.error ?? "Couldn't book that week.");
  }
  return (
    <div>
      <b>Prepaid cut: pick your week</b>
      {weeks === null ? (
        <div className="hint" style={{ margin: 0 }}>
          Loading weeks...
        </div>
      ) : weeks.length === 0 ? (
        <div className="hint" style={{ margin: 0 }}>
          No weeks are open for this cut yet. Check back after week 1.
        </div>
      ) : (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
          <label className="sr-only" htmlFor={`wk-${cutIndex}`}>
            Week for this cut
          </label>
          <select id={`wk-${cutIndex}`} value={week} onChange={(e) => setWeek(e.target.value)}>
            <option value="">Choose a week</option>
            {weeks.map((w) => (
              <option key={w.monday} value={w.monday}>
                Week of {w.label}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-gold btn-sm" disabled={busy} onClick={book}>
            {busy ? "Booking..." : "Book this week"}
          </button>
        </div>
      )}
      {msg && <div className="err">{msg}</div>}
    </div>
  );
}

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

  const left = remaining(b.holdExpiresAt, now);
  const expiredNow = b.status === "pending" && left === "0:00:00";
  const status = expiredNow ? "expired" : b.status;

  return (
    <div>
      <div className={`status-hero ${status}`}>
        {status === "pending" && (
          <>
            <p className="kicker">
              {isNew ? "Dates on hold" : "Waiting for payment"}
            </p>
            <h1 style={{ fontSize: "2rem" }}>Send your e-transfer to secure your dates</h1>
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
            <p style={{ margin: 0 }}>Your cuts are confirmed. Thank you for supporting a local Indigenous-owned business.</p>
          </>
        )}
        {status === "waitlist" && (
          <>
            <p className="kicker">
              Waitlist
            </p>
            <h1 style={{ fontSize: "2rem" }}>You're on the waitlist</h1>
            <p style={{ margin: 0 }}>All home spots are booked right now. Please don't send payment. We'll email you if a spot opens up.</p>
          </>
        )}
        {status === "expired" && (
          <>
            <h1 style={{ fontSize: "2rem" }}>This hold has ended</h1>
            <p>
              We didn't receive an e-transfer within {b.holdHours} hours, so these dates were released. If you already sent payment, email us with code <b>{b.code}</b>.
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
            {b.cuts.map((c, i) => (
              <tr key={i}>
                <td>
                  {!c.date ? (
                    b.kind === "waitlist" ? (
                      <>
                        <b>Week 2 or later</b>
                        <div className="hint" style={{ margin: 0 }}>
                          You&apos;re on the list. We place you in a week as soon as the regular season opens and email you.
                        </div>
                      </>
                    ) : (
                      <PickWeek code={b.code} cutIndex={i} paid={b.status === "confirmed"} onBooked={setB} />
                    )
                  ) : c.serviceDate ? (
                    <>
                      <b>{prettyDate(c.serviceDate, { year: "numeric", weekday: "long", month: "long" })}</b>
                      <span className="badge green" style={{ marginLeft: 8, fontSize: "0.65rem" }}>
                        {c.status === "done" ? "cut" : "confirmed day"}
                      </span>
                    </>
                  ) : (
                    <>
                      Week of {weekLabel(c.date)}
                      <div className="hint" style={{ margin: 0 }}>
                        We&apos;ll email your exact day once that day&apos;s route is set.
                      </div>
                    </>
                  )}
                  {c.priceTier === "first" && !c.prepaid && (
                    <span className="badge" style={{ marginLeft: 8, fontSize: "0.65rem" }}>
                      pre-book price
                    </span>
                  )}
                </td>
                <td>{c.prepaid ? "Prepaid $0" : money(c.total)}</td>
              </tr>
            ))}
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
        <p className="note" style={{ marginTop: 16, marginBottom: 0 }}>
          Save this page or your email to check your booking later. Questions? Email {b.etransferEmail} with your code.
        </p>
      </div>
    </div>
  );
}
