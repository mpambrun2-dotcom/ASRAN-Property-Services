"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { WORKERS, type Settings } from "@/lib/config";
import { addDays, formatISO, money, parseDate, prettyDate, prettyDateTime, todayInSask, weekday } from "@/lib/pricing";
import type { Booking, BookedCut } from "@/lib/types";
import { ZonesEditor } from "./ZonesEditor";
import dynamic from "next/dynamic";

const RoutesView = dynamic(() => import("./RoutesView").then((m) => m.RoutesView), { ssr: false, loading: () => <p>Loading routes...</p> });
const HousingMap = dynamic(() => import("./HousingMap").then((m) => m.HousingMap), { ssr: false, loading: () => <p>Loading map...</p> });

type Data = { settings: Settings; bookings: Booking[]; storage: "redis" | "file"; emailReady: boolean };
type Tab = "overview" | "routes" | "calendar" | "bookings" | "housing" | "zones" | "settings";
const TAB_LABEL: Record<Tab, string> = { overview: "Overview", routes: "Routes", calendar: "Calendar", bookings: "Bookings", housing: "Housing map", zones: "Zones", settings: "Settings" };

const STATUS_BADGE: Record<Booking["status"], string> = {
  pending: "amber",
  confirmed: "green",
  waitlist: "blue",
  expired: "grey",
  cancelled: "red",
};
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const workerColor = (id: string) => WORKERS.find((w) => w.id === id)?.color ?? "#d4a63a";
const workerName = (id: string) => WORKERS.find((w) => w.id === id)?.name ?? id;

function timeLeft(iso: string | null) {
  if (!iso) return "";
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const h = Math.floor(ms / 3600_000);
  const m = Math.floor((ms % 3600_000) / 60_000);
  return `${h}h ${m}m left`;
}

export function AdminApp() {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/bookings", { cache: "no-store" });
    if (res.status === 401) return window.location.reload();
    if (!res.ok) return setError("Couldn't load bookings.");
    setData(await res.json());
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  async function act(code: string, action: Record<string, unknown>) {
    setError(null);
    const res = await fetch(`/api/admin/bookings/${code}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) });
    if (!res.ok) setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Action failed.");
    await load();
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    window.location.reload();
  }

  const selected = data?.bookings.find((b) => b.code === open) ?? null;

  return (
    <div className="admin">
      <div className="admin-bar">
        <div className="wrap">
          <strong style={{ color: "var(--straw)", fontFamily: "var(--display)", fontSize: "1.15rem" }}>ASRAN owner dashboard</strong>
          <nav className="admin-tabs" aria-label="Dashboard sections">
            {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
              <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
                {TAB_LABEL[t]}
              </button>
            ))}
            <button onClick={logout}>Sign out</button>
          </nav>
        </div>
      </div>
      <main>
        <div className="wrap">
          {data?.storage === "file" && (
            <div className="banner warn">
              <b>Preview storage:</b> bookings are saved temporarily. Connect the bookings database (Upstash Redis) in Vercel before going live.
            </div>
          )}
          {data && !data.emailReady && <div className="banner info">Email isn't set up on this copy of the site, so confirmation emails won't send.</div>}
          {error && <div className="banner warn">{error}</div>}
          {!data ? (
            <p>Loading...</p>
          ) : tab === "overview" ? (
            <Overview data={data} onOpen={setOpen} onConfirm={(c) => act(c, { type: "confirm" })} />
          ) : tab === "routes" ? (
            <RoutesView zones={data.settings.zones} />
          ) : tab === "calendar" ? (
            <CalendarView data={data} onOpen={setOpen} />
          ) : tab === "bookings" ? (
            <BookingsTable data={data} onOpen={setOpen} />
          ) : tab === "housing" ? (
            <HousingMap zones={data.settings.zones} />
          ) : tab === "zones" ? (
            <ZonesEditor initial={data.settings.zones} onSaved={load} />
          ) : (
            <SettingsForm settings={data.settings} onSaved={load} />
          )}
        </div>
      </main>
      {selected && data && <Drawer b={selected} settings={data.settings} onClose={() => setOpen(null)} act={act} />}
    </div>
  );
}

/* ---------------- Overview ---------------- */

function Overview({ data, onOpen, onConfirm }: { data: Data; onOpen: (c: string) => void; onConfirm: (c: string) => void }) {
  const { bookings, settings } = data;
  const active = bookings.filter((b) => b.status === "pending" || b.status === "confirmed");
  const homes = new Set(active.map((b) => b.houseNumber)).size;
  const pending = bookings.filter((b) => b.status === "pending").sort((a, b) => (a.holdExpiresAt ?? "").localeCompare(b.holdExpiresAt ?? ""));
  const confirmed = bookings.filter((b) => b.status === "confirmed");
  const collected = confirmed.reduce((s, b) => s + b.total, 0);
  const cuts = confirmed.reduce((s, b) => s + b.cuts.length, 0);
  const waitlist = bookings.filter((b) => b.kind === "waitlist" && b.status === "confirmed" && b.cuts.some((c) => !c.date));
  const prebooked = active.filter((b) => b.kind === "prebook").length;
  const [seasonMsg, setSeasonMsg] = useState<string | null>(null);
  async function openSeason() {
    if (!confirm(`Open the regular season? The booking page switches to ${money(settings.prices.regularResidential)} cuts for week 2 onward, and the ${waitlist.length} paid waitlist customers are placed into weeks now.`)) return;
    const res = await fetch("/api/admin/season", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ open: true }) });
    const d = (await res.json()) as { placed?: unknown[]; unplaced?: unknown[]; error?: string };
    setSeasonMsg(res.ok ? `Regular season is open. ${d.placed?.length ?? 0} waitlist customers placed${d.unplaced?.length ? `, ${d.unplaced.length} couldn't fit yet` : ""}. Reload to see it.` : d.error ?? "That didn't work.");
  }

  return (
    <>
      <div className="day-alert" style={{ background: settings.regularSeasonOpen ? "#eef6ec" : undefined }}>
        <span>
          {settings.regularSeasonOpen ? (
            <b>Regular season is open ({money(settings.prices.regularResidential)} cuts).</b>
          ) : prebooked >= settings.homeCap ? (
            <>
              <b>Pre-booking is full ({prebooked}/{settings.homeCap}).</b> {waitlist.length} paid customers are waiting for week 2 onward.
            </>
          ) : (
            <>
              <b>
                Pre-booking: {prebooked}/{settings.homeCap} homes.
              </b>{" "}
              When it fills, new customers pay {money(settings.prices.regularResidential)} and wait for week 2 until you open the regular season.
            </>
          )}
        </span>
        {!settings.regularSeasonOpen && (
          <button className="btn btn-gold btn-sm" onClick={openSeason}>
            Open regular season
          </button>
        )}
      </div>
      {seasonMsg && <p className="note" style={{ fontWeight: 700 }}>{seasonMsg}</p>}
      <div className="stats">
        <div className="stat">
          <b>{homes}</b>
          <span>Homes booked</span>
        </div>
        <div className={`stat${pending.length ? " alert" : ""}`}>
          <b>{pending.length}</b>
          <span>Waiting on e-transfer</span>
        </div>
        <div className="stat">
          <b>{money(collected)}</b>
          <span>Paid & confirmed</span>
        </div>
        <div className="stat">
          <b>{cuts}</b>
          <span>Confirmed cuts</span>
        </div>
        <div className="stat">
          <b>{waitlist.length}</b>
          <span>Waitlist</span>
        </div>
      </div>

      <h2 style={{ fontSize: "1.4rem" }}>Check your e-transfers</h2>
      <p className="note">Match each e-transfer by amount, sender email and booking code, then confirm. The customer gets a confirmation email.</p>
      {pending.length === 0 ? (
        <div className="card">No bookings waiting on payment.</div>
      ) : (
        <table className="admin-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>House</th>
              <th>Customer / email</th>
              <th>Amount</th>
              <th>Hold</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {pending.map((b) => (
              <tr key={b.code}>
                <td>
                  <button className="copy" onClick={() => onOpen(b.code)}>
                    {b.code}
                  </button>
                </td>
                <td>#{b.houseNumberDisplay}</td>
                <td>
                  {b.name}
                  <br />
                  <span className="note">{b.email}</span>
                </td>
                <td>
                  <b>{money(b.total)}</b>
                </td>
                <td>{timeLeft(b.holdExpiresAt)}</td>
                <td>
                  <button
                    className="btn btn-dark btn-sm"
                    onClick={() => {
                      if (confirm(`Confirm ${money(b.total)} e-transfer from ${b.email} for ${b.code}?`)) onConfirm(b.code);
                    }}
                  >
                    Payment received
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2 style={{ fontSize: "1.4rem", marginTop: 30 }}>Next 7 service days</h2>
      <UpcomingDays data={data} onOpen={onOpen} />
    </>
  );
}

function UpcomingDays({ data, onOpen }: { data: Data; onOpen: (c: string) => void }) {
  const days: string[] = [];
  let d = todayInSask() < data.settings.calendarStart ? data.settings.calendarStart : todayInSask();
  for (let i = 0; i < 40 && days.length < 7; i++) {
    if (data.settings.operatingDays.includes(weekday(d))) days.push(d);
    d = addDays(d, 1);
  }
  return (
    <div className="grid g4">
      {days.map((day) => {
        const items = cutsOn(data.bookings, day);
        return (
          <div className="card" key={day} style={{ padding: 16 }}>
            <b>{prettyDate(day)}</b>
            <div className="note">
              {items.length}/{data.settings.dailyCapacity} cuts
            </div>
            {items.slice(0, 5).map(({ b }) => (
              <div key={b.code} className={`pill ${b.status}`} style={{ ["--w" as string]: workerColor(b.workerId), cursor: "pointer", marginTop: 4 }} onClick={() => onOpen(b.code)}>
                #{b.houseNumberDisplay} {b.name}
              </div>
            ))}
            {items.length > 5 && <div className="more">+{items.length - 5} more</div>}
          </div>
        );
      })}
    </div>
  );
}

function cutsOn(bookings: Booking[], date: string) {
  const out: { b: Booking; c: BookedCut }[] = [];
  for (const b of bookings) {
    if (b.status !== "pending" && b.status !== "confirmed") continue;
    for (const c of b.cuts) if ((c.serviceDate ?? c.date) === date) out.push({ b, c });
  }
  return out.sort((x, y) => (x.b.area + x.b.houseNumber).localeCompare(y.b.area + y.b.houseNumber, undefined, { numeric: true }));
}

/* ---------------- Calendar ---------------- */

function CalendarView({ data, onOpen }: { data: Data; onOpen: (c: string) => void }) {
  const { settings, bookings } = data;
  const startMonth = (todayInSask() > settings.calendarStart ? todayInSask() : settings.calendarStart).slice(0, 7);
  const [month, setMonth] = useState(startMonth);
  const [picked, setPicked] = useState<string | null>(null);

  const cells = useMemo(() => {
    const first = `${month}-01`;
    const out: (string | null)[] = Array.from({ length: weekday(first) }, () => null);
    let d = first;
    while (d.slice(0, 7) === month) {
      out.push(d);
      d = addDays(d, 1);
    }
    return out;
  }, [month]);

  const shift = (n: number) => {
    const d = parseDate(`${month}-01`);
    d.setUTCMonth(d.getUTCMonth() + n);
    setMonth(formatISO(d).slice(0, 7));
  };
  const label = parseDate(`${month}-01`).toLocaleDateString("en-CA", { month: "long", year: "numeric", timeZone: "UTC" });
  const today = todayInSask();
  const dayItems = picked ? cutsOn(bookings, picked) : [];

  return (
    <>
      <div className="toolbar" style={{ justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button className="btn btn-line btn-sm" onClick={() => shift(-1)}>
            ‹
          </button>
          <h2 style={{ fontSize: "1.4rem", margin: 0, minWidth: 200, textAlign: "center" }}>{label}</h2>
          <button className="btn btn-line btn-sm" onClick={() => shift(1)}>
            ›
          </button>
        </div>
        <div className="worker-key">
          {WORKERS.map((w) => (
            <span key={w.id}>
              <i style={{ background: w.color }} /> {w.name}
              {!w.active && " (coming soon)"}
            </span>
          ))}
          <span>
            <i style={{ background: "var(--ok-bg)", border: "1px solid #9ccfaa" }} /> Paid
          </span>
          <span>
            <i style={{ background: "var(--warn-bg)", border: "1px solid #e6c47a" }} /> Awaiting payment
          </span>
        </div>
      </div>
      <div className="admin-cal">
        {DOW.map((d) => (
          <div className="dow" key={d} style={{ textAlign: "center", fontSize: "0.75rem", fontWeight: 800, color: "var(--ink-2)" }}>
            {d}
          </div>
        ))}
        {cells.map((d, i) => {
          if (!d) return <div className="acell blank" key={`b${i}`} />;
          const items = cutsOn(bookings, d);
          const off = !settings.operatingDays.includes(weekday(d)) || settings.blackoutDates.includes(d) || d < settings.calendarStart || d > settings.calendarEnd;
          const pct = Math.min(100, (items.length / settings.dailyCapacity) * 100);
          const color = pct >= 100 ? "var(--full)" : pct >= 70 ? "var(--warn)" : "var(--ok)";
          return (
            <button key={d} className={`acell${off ? " off" : ""}${d === today ? " today" : ""}${picked === d ? " picked" : ""}`} onClick={() => setPicked(d)}>
              <div className="top">
                <span>{Number(d.slice(8))}</span>
                {!off && (
                  <span className="load">
                    {items.length}/{settings.dailyCapacity}
                  </span>
                )}
              </div>
              {!off && (
                <div className="meter">
                  <i style={{ width: `${pct}%`, background: color }} />
                </div>
              )}
              {items.slice(0, 3).map(({ b, c }) => (
                <span key={b.code} className={`pill ${c.status === "done" || c.status === "missed" ? c.status : b.status}`} style={{ ["--w" as string]: workerColor(b.workerId) }}>
                  #{b.houseNumberDisplay}
                </span>
              ))}
              {items.length > 3 && <span className="more">+{items.length - 3}</span>}
            </button>
          );
        })}
      </div>

      {picked && (
        <div className="panel day-list" style={{ marginTop: 22 }}>
          <div className="toolbar" style={{ justifyContent: "space-between" }}>
            <h2 style={{ fontSize: "1.4rem", margin: 0 }}>{prettyDate(picked, { year: "numeric", weekday: "long", month: "long" })}</h2>
            <a className="btn btn-line btn-sm" href={`/api/admin/export?date=${picked}`}>
              Download route sheet (CSV)
            </a>
          </div>
          {dayItems.length === 0 ? (
            <p className="note">No cuts booked.</p>
          ) : (
            dayItems.map(({ b, c }) => (
              <div className="item" key={b.code} style={{ ["--w" as string]: workerColor(b.workerId) }}>
                <div>
                  <b>
                    #{b.houseNumberDisplay} · {b.name}
                  </b>{" "}
                  <span className={`badge ${STATUS_BADGE[b.status]}`}>{b.status === "confirmed" ? "paid" : b.status}</span>
                  <div className="note">
                    {b.area}
                    {b.directions ? ` · ${b.directions}` : ""} · {b.phone}
                    {b.addons.trim ? " · Trim" : ""}
                    {b.addons.blow ? " · Blow" : ""} · {c.status ?? "scheduled"}
                  </div>
                </div>
                <button className="btn btn-line btn-sm" onClick={() => onOpen(b.code)}>
                  Open
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </>
  );
}

/* ---------------- Bookings table ---------------- */

function BookingsTable({ data, onOpen }: { data: Data; onOpen: (c: string) => void }) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | Booking["status"]>("all");
  const rows = data.bookings.filter((b) => {
    if (status !== "all" && b.status !== status) return false;
    const hay = `${b.code} ${b.houseNumberDisplay} ${b.name} ${b.email} ${b.phone} ${b.businessName}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });
  return (
    <>
      <div className="toolbar">
        <input placeholder="Search name, house #, email, code" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 260 }} />
        <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">All statuses</option>
          <option value="pending">Waiting on payment</option>
          <option value="confirmed">Confirmed</option>
          <option value="waitlist">Waitlist</option>
          <option value="expired">Expired</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <a className="btn btn-line btn-sm" href="/api/admin/export">
          Export season (CSV)
        </a>
        <span className="note">{rows.length} bookings</span>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Status</th>
              <th>House</th>
              <th>Customer</th>
              <th>Cuts</th>
              <th>Total</th>
              <th>Booked</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.code} className="clickable" onClick={() => onOpen(b.code)}>
                <td>
                  <b>{b.code}</b>
                </td>
                <td>
                  <span className={`badge ${STATUS_BADGE[b.status]}`}>{b.status}</span>
                </td>
                <td>
                  #{b.houseNumberDisplay}
                  <div className="note">{b.area}</div>
                </td>
                <td>
                  {b.name}
                  {b.businessName && <div className="note">{b.businessName}</div>}
                  <div className="note">{b.email}</div>
                </td>
                <td>
                  {b.cuts.length}
                  <div className="note">from {b.cuts[0] ? prettyDate(b.cuts[0].date) : "-"}</div>
                </td>
                <td>{money(b.total)}</td>
                <td className="note">{prettyDateTime(b.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------- Booking drawer ---------------- */

function Drawer({ b, settings, onClose, act }: { b: Booking; settings: Settings; onClose: () => void; act: (code: string, a: Record<string, unknown>) => Promise<void> }) {
  const [note, setNote] = useState(b.adminNotes);
  const [payNote, setPayNote] = useState("");
  return (
    <div className="drawer-bg" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} aria-label={`Booking ${b.code}`}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
          <div>
            <span className={`badge ${STATUS_BADGE[b.status]}`}>{b.status}</span>
            <h2 style={{ marginTop: 8 }}>
              {b.code} · #{b.houseNumberDisplay}
            </h2>
          </div>
          <button className="btn btn-line btn-sm" onClick={onClose}>
            Close
          </button>
        </div>
        <dl className="kv">
          <dt>Customer</dt>
          <dd>
            {b.name}
            {b.businessName && ` (${b.businessName})`}
          </dd>
          <dt>Email</dt>
          <dd>{b.email}</dd>
          <dt>Phone</dt>
          <dd>
            <a href={`tel:${b.phone}`}>{b.phone}</a>
          </dd>
          <dt>Type / area</dt>
          <dd>
            {b.customerType} · {b.area}
          </dd>
          <dt>Registered homeowner</dt>
          <dd>{b.isHomeowner === false ? `${b.homeownerName} (booked by ${b.name})` : b.homeownerName || b.name}</dd>
          <dt>Dogs</dt>
          <dd>{b.dogs ? "Yes, dogs on the property" : "No"}</dd>
          {b.access && (
            <>
              <dt>Access</dt>
              <dd>{b.access}</dd>
            </>
          )}
          {b.lat != null && b.lng != null && (
            <>
              <dt>Location</dt>
              <dd>
                <a href={`https://www.google.com/maps/dir/?api=1&destination=${b.lat},${b.lng}`} target="_blank" rel="noreferrer">
                  Navigate to this home
                </a>
              </dd>
            </>
          )}
          {b.directions && (
            <>
              <dt>Directions</dt>
              <dd>{b.directions}</dd>
            </>
          )}
          <dt>Add-ons</dt>
          <dd>{[b.addons.trim && "Trimming", b.addons.blow && "Blowing"].filter(Boolean).join(", ") || "None"}</dd>
          <dt>Total</dt>
          <dd>
            {money(b.total)} ({b.phase === "prebook" ? "pre-booking pricing" : "in-season pricing"})
          </dd>
          {b.holdExpiresAt && (
            <>
              <dt>Hold</dt>
              <dd>
                until {prettyDateTime(b.holdExpiresAt)} ({timeLeft(b.holdExpiresAt)})
              </dd>
            </>
          )}
          {b.paidAt && (
            <>
              <dt>Paid</dt>
              <dd>
                {prettyDateTime(b.paidAt)} {b.paymentNote && `· ${b.paymentNote}`}
              </dd>
            </>
          )}
          {b.notes && (
            <>
              <dt>Customer notes</dt>
              <dd>{b.notes}</dd>
            </>
          )}
        </dl>

        {(b.status === "pending" || b.status === "expired") && (
          <div className="callout ok" style={{ marginBottom: 16 }}>
            <b>
              Expected: {money(b.total)} from {b.email}, message {b.code}
            </b>
            <div className="field" style={{ margin: "10px 0" }}>
              <input type="text" placeholder="Payment note (e.g. Interac ref #)" value={payNote} onChange={(e) => setPayNote(e.target.value)} />
            </div>
            <button className="btn btn-dark btn-sm" onClick={() => act(b.code, { type: "confirm", paymentNote: payNote })}>
              Payment received: confirm booking
            </button>
            {b.status === "expired" && <p className="note" style={{ margin: "8px 0 0" }}>Hold expired. Check the calendar still has room on these days before confirming.</p>}
          </div>
        )}

        <h3>Cuts</h3>
        <table className="cuts">
          <tbody>
            {b.cuts.map((c, i) => (
              <tr key={i}>
                <td>
                  {c.serviceDate
                    ? prettyDate(c.serviceDate, { year: "numeric" })
                    : c.date
                      ? `Week of ${prettyDate(c.date, { year: "numeric" })}`
                      : b.kind === "waitlist"
                        ? "Waiting for week 2+"
                        : "Prepaid, week not picked"}
                  <div className="note">
                    {c.prepaid ? "prepaid $0" : money(c.total)} · {c.priceTier === "first" ? "pre-book deal" : c.priceTier}
                  </div>
                </td>
                <td>
                  {c.date && <select value={c.status ?? "scheduled"} onChange={(e) => act(b.code, { type: "cutStatus", date: c.date, status: e.target.value })}>
                    <option value="scheduled">Scheduled</option>
                    <option value="done">Done</option>
                    <option value="missed">Missed</option>
                    <option value="skipped">Skipped</option>
                  </select>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="field" style={{ marginTop: 18 }}>
          <label>Assigned to</label>
          <select value={b.workerId} onChange={(e) => act(b.code, { type: "assign", workerId: e.target.value })}>
            {WORKERS.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
                {!w.active ? " (coming soon)" : ""}
              </option>
            ))}
          </select>
          <div className="hint">
            <span style={{ display: "inline-block", width: 10, height: 10, background: workerColor(b.workerId), borderRadius: 2 }} /> {workerName(b.workerId)}
          </div>
        </div>
        <div className="field">
          <label>Private notes</label>
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== b.adminNotes && act(b.code, { type: "notes", adminNotes: note })} />
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(b.status === "expired" || b.status === "cancelled" || b.status === "waitlist") && (
            <button className="btn btn-line btn-sm" onClick={() => act(b.code, { type: "reopen", holdHours: settings.holdHours })}>
              {b.status === "waitlist" ? "Offer spot (start payment hold)" : "Reopen with new hold"}
            </button>
          )}
          {b.status !== "cancelled" && (
            <button
              className="btn btn-line btn-sm"
              style={{ color: "var(--full)" }}
              onClick={() => {
                const reason = prompt("Reason for cancelling (optional)") ?? undefined;
                if (reason !== undefined) act(b.code, { type: "cancel", reason });
              }}
            >
              Cancel booking
            </button>
          )}
        </div>

        <h3 style={{ marginTop: 24 }}>History</h3>
        <div className="history">
          {[...b.history].reverse().map((h, i) => (
            <div key={i}>
              <b>{prettyDateTime(h.at)}</b> · {h.event}
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}

/* ---------------- Settings ---------------- */

function SettingsForm({ settings, onSaved }: { settings: Settings; onSaved: () => void }) {
  const [s, setS] = useState<Settings>(settings);
  const [msg, setMsg] = useState<string | null>(null);
  const [blackout, setBlackout] = useState(settings.blackoutDates.join(", "));
  const num = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: Number(e.target.value) });
  const price = (k: keyof Settings["prices"]) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, prices: { ...s.prices, [k]: Number(e.target.value) } });

  async function save() {
    setMsg(null);
    const body = { ...s, blackoutDates: blackout.split(/[\s,]+/).filter(Boolean) };
    const res = await fetch("/api/admin/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = (await res.json()) as { error?: string };
    setMsg(res.ok ? "Saved. The website updated right away." : json.error ?? "Couldn't save.");
    if (res.ok) onSaved();
  }

  return (
    <div className="panel">
      <h2 style={{ fontSize: "1.5rem" }}>Season settings</h2>
      <p className="note">Changes apply to the website immediately. Prices only affect new bookings. Paid bookings keep their price.</p>
      <div className="settings-grid">
        <div className="field">
          <label>Opening day</label>
          <input type="date" value={s.openingDay ?? ""} onChange={(e) => setS({ ...s, openingDay: e.target.value || null })} />
          <div className="hint">At {s.openingTime} that day, pre-booking prices end automatically. Leave blank until it's decided.</div>
        </div>
        <div className="field">
          <label>Price switch time (Saskatchewan time)</label>
          <input type="time" value={s.openingTime} onChange={(e) => setS({ ...s, openingTime: e.target.value })} />
        </div>
        <div className="field">
          <label>Calendar opens (first bookable day)</label>
          <input type="date" value={s.calendarStart} onChange={(e) => setS({ ...s, calendarStart: e.target.value })} />
        </div>
        <div className="field">
          <label>Calendar closes (last bookable day)</label>
          <input type="date" value={s.calendarEnd} onChange={(e) => setS({ ...s, calendarEnd: e.target.value })} />
        </div>
        <div className="field">
          <label>Season home limit</label>
          <input type="number" min={1} value={s.homeCap} onChange={num("homeCap")} />
        </div>
        <div className="field">
          <label>Homes per day (most)</label>
          <input type="number" min={1} value={s.dailyCapacity} onChange={num("dailyCapacity")} />
          <div className="hint">Raise this when you add a crew or Cedrick joins.</div>
        </div>
        <div className="field">
          <label>Minutes per home</label>
          <input type="number" min={5} value={s.minutesPerHome} onChange={num("minutesPerHome")} />
          <div className="hint">Average for one person, trim and blow included. Used to estimate each day&apos;s hours.</div>
        </div>
        <div className="field">
          <label>Longest planned day (minutes)</label>
          <input type="number" min={60} step={15} value={s.maxDayMinutes} onChange={num("maxDayMinutes")} />
          <div className="hint">Cutting plus driving. 660 = 11 hours, leaving room under your 12-hour limit.</div>
        </div>
        <div className="field">
          <label>Payment hold (hours)</label>
          <input type="number" min={1} value={s.holdHours} onChange={num("holdHours")} />
        </div>
        <div className="field">
          <label>E-transfer email</label>
          <input type="email" value={s.etransferEmail} onChange={(e) => setS({ ...s, etransferEmail: e.target.value })} />
        </div>
      </div>
      <div className="field">
        <span className="label">Service days</span>
        <div className="dow-pick">
          {DOW.map((d, i) => (
            <label key={d} className={s.operatingDays.includes(i) ? "on" : ""}>
              <input
                type="checkbox"
                checked={s.operatingDays.includes(i)}
                onChange={(e) => setS({ ...s, operatingDays: e.target.checked ? [...s.operatingDays, i].sort() : s.operatingDays.filter((x) => x !== i) })}
              />
              {d}
            </label>
          ))}
        </div>
      </div>
      <div className="field">
        <label>Closed dates (YYYY-MM-DD, separated by commas)</label>
        <input type="text" value={blackout} onChange={(e) => setBlackout(e.target.value)} placeholder="2027-07-01, 2027-08-02" />
      </div>

      <h3 style={{ marginTop: 10 }}>Prices</h3>
      <div className="settings-grid">
        <div className="field">
          <label>Pre-book · homes · first cuts ($)</label>
          <input type="number" min={0} value={s.prices.prebookResidentialFirst} onChange={price("prebookResidentialFirst")} />
        </div>
        <div className="field">
          <label>How many first cuts get that price</label>
          <input type="number" min={0} value={s.prices.prebookResidentialFirstCount} onChange={price("prebookResidentialFirstCount")} />
        </div>
        <div className="field">
          <label>Pre-book · homes · extra cuts ($)</label>
          <input type="number" min={0} value={s.prices.prebookResidentialAfter} onChange={price("prebookResidentialAfter")} />
        </div>
        <div className="field">
          <label>Pre-book · business ($)</label>
          <input type="number" min={0} value={s.prices.prebookBusiness} onChange={price("prebookBusiness")} />
        </div>
        <div className="field">
          <label>In-season · homes ($)</label>
          <input type="number" min={0} value={s.prices.regularResidential} onChange={price("regularResidential")} />
        </div>
        <div className="field">
          <label>In-season · business ($)</label>
          <input type="number" min={0} value={s.prices.regularBusiness} onChange={price("regularBusiness")} />
        </div>
        <div className="field">
          <label>Add-on · trimming ($)</label>
          <input type="number" min={0} value={s.prices.addonTrim} onChange={price("addonTrim")} />
        </div>
        <div className="field">
          <label>Add-on · blowing ($)</label>
          <input type="number" min={0} value={s.prices.addonBlow} onChange={price("addonBlow")} />
        </div>
      </div>
      <label className="agree" style={{ marginTop: 0 }}>
        <input type="checkbox" checked={s.bookingOpen} onChange={(e) => setS({ ...s, bookingOpen: e.target.checked })} />
        <span>Online booking is open</span>
      </label>
      <div className="actions">
        <span className="note">{msg}</span>
        <button className="btn btn-gold" onClick={save}>
          Save settings
        </button>
      </div>
    </div>
  );
}
