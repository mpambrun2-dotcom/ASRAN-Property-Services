"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { WORKERS, type Settings } from "@/lib/config";
import { addDays, formatISO, money, parseDate, prettyDate, prettyDateTime, todayInSask, weekday, weekLabel } from "@/lib/pricing";
import type { Alert } from "@/lib/store";
import { ReviewsView, StatsView } from "./StatsReviews";
import type { Booking, BookedCut } from "@/lib/types";
import { ZonesEditor } from "./ZonesEditor";
import dynamic from "next/dynamic";

const RoutesView = dynamic(() => import("./RoutesView").then((m) => m.RoutesView), { ssr: false, loading: () => <p>Loading routes...</p> });
const HousingMap = dynamic(() => import("./HousingMap").then((m) => m.HousingMap), { ssr: false, loading: () => <p>Loading map...</p> });

type Data = { settings: Settings; bookings: Booking[]; storage: "redis" | "file"; emailReady: boolean };
type Tab = "overview" | "routes" | "calendar" | "bookings" | "reviews" | "stats" | "housing" | "zones" | "settings";
const TAB_LABEL: Record<Tab, string> = {
  overview: "Overview",
  routes: "Routes",
  calendar: "Calendar",
  bookings: "Bookings",
  reviews: "Reviews",
  stats: "Website stats",
  housing: "Housing map",
  zones: "Zones",
  settings: "Settings",
};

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
  const [focus, setFocus] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);

  const loadAlerts = useCallback(async (refresh = false) => {
    const res = await fetch(`/api/admin/alerts${refresh ? "?refresh=1" : ""}`, { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as { alerts: Alert[] };
    setAlerts(json.alerts);
    // Show the count on the app icon (Android/desktop).
    try {
      const n = json.alerts.filter((a) => a.kind !== "info").length;
      const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
      if (n) await nav.setAppBadge?.(n);
      else await nav.clearAppBadge?.();
    } catch {
      /* not supported */
    }
  }, []);

  useEffect(() => {
    loadAlerts(true);
    const t = setInterval(() => loadAlerts(false), 60_000);
    // Open on the routes tab when a notification was tapped.
    const want = new URLSearchParams(window.location.search).get("tab");
    if (want === "routes" || want === "reviews") setTab(want);
    return () => clearInterval(t);
  }, [loadAlerts]);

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
          <AlertsBar
            alerts={alerts}
            onReview={(d) => {
              setFocus(d);
              setTab("routes");
            }}
            onReviews={() => setTab("reviews")}
            onDismiss={async (id) => {
              await fetch("/api/admin/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
              loadAlerts(false);
            }}
          />
          <PhoneAlerts />
          {!data ? (
            <p>Loading...</p>
          ) : tab === "overview" ? (
            <Overview data={data} onOpen={setOpen} onConfirm={(c) => act(c, { type: "confirm" })} onSeason={load} />
          ) : tab === "routes" ? (
            <RoutesView
              key={focus ?? "routes"}
              zones={data.settings.zones}
              focus={focus}
              onChanged={() => {
                load();
                loadAlerts(false);
              }}
            />
          ) : tab === "calendar" ? (
            <CalendarView data={data} onOpen={setOpen} />
          ) : tab === "bookings" ? (
            <BookingsTable data={data} onOpen={setOpen} />
          ) : tab === "housing" ? (
            <HousingMap zones={data.settings.zones} />
          ) : tab === "reviews" ? (
            <ReviewsView />
          ) : tab === "stats" ? (
            <StatsView />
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

/* ---------------- Alerts ---------------- */

function AlertsBar({ alerts, onReview, onDismiss, onReviews }: { alerts: Alert[]; onReview: (date: string | null) => void; onDismiss: (id: string) => void; onReviews: () => void }) {
  if (!alerts.length) return null;
  return (
    <div style={{ marginBottom: 18 }}>
      {alerts.map((a) => (
        <div key={a.id} className={`alert-card${a.kind === "info" ? " info" : ""}`} role="alert">
          <div>
            <b>
              {a.kind === "info" ? "" : "⚠️ "}
              {a.title}
            </b>
            <p>{a.body}</p>
          </div>
          <div className="toolbar">
            {a.kind !== "overflow" && a.date && (
              <button className="btn btn-gold btn-sm" onClick={() => onReview(a.date)}>
                {a.kind === "info" ? "View" : "Review & confirm"}
              </button>
            )}
            {a.kind === "overflow" && (
              <button className="btn btn-gold btn-sm" onClick={() => onReview(a.date)}>
                View week
              </button>
            )}
            {a.id.startsWith("review:") && (
              <button className="btn btn-gold btn-sm" onClick={onReviews}>
                Open reviews
              </button>
            )}
            {a.kind === "info" && (
              <button className="btn btn-line btn-sm" onClick={() => onDismiss(a.id)}>
                Dismiss
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function urlB64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Turn on phone notifications for this device. */
function PhoneAlerts() {
  const [state, setState] = useState<"checking" | "on" | "off" | "unsupported" | "blocked">("checking");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState("unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      const reg = await navigator.serviceWorker.register("/owner-sw.js", { scope: "/admin" });
      const sub = await reg.pushManager.getSubscription();
      setState(sub && Notification.permission === "granted" ? "on" : "off");
      // Keep the server's copy fresh.
      if (sub) fetch("/api/admin/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON() }) });
    })().catch(() => setState("unsupported"));
  }, []);
  async function turnOn() {
    setBusy(true);
    try {
      const { publicKey } = (await (await fetch("/api/admin/push")).json()) as { publicKey: string | null };
      if (!publicKey) {
        alert("Phone alerts aren't set up on the server yet.");
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "blocked" : "off");
      const reg = await navigator.serviceWorker.register("/owner-sw.js", { scope: "/admin" });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(publicKey) });
      await fetch("/api/admin/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON() }) });
      await fetch("/api/admin/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ test: true }) });
      setState("on");
    } catch {
      alert("Couldn't turn on phone alerts on this device.");
    } finally {
      setBusy(false);
    }
  }
  if (state === "on" || state === "checking" || state === "unsupported") return null;
  return (
    <div className="banner info" style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <span>
        <b>Turn on phone alerts</b> so you&apos;re notified the moment a day is fully booked and needs your confirmation.
        {state === "blocked" && " Notifications are blocked for this site. Allow them in your phone's settings for ASRAN Owner, then come back."}
      </span>
      {state === "off" && (
        <button className="btn btn-gold btn-sm" disabled={busy} onClick={turnOn}>
          {busy ? "Turning on..." : "Turn on alerts"}
        </button>
      )}
    </div>
  );
}

function CreditBox({ b, settings, act }: { b: Booking; settings: Settings; act: (code: string, a: Record<string, unknown>) => Promise<void> }) {
  const [week, setWeek] = useState("");
  const weeks: string[] = [];
  const first = (() => {
    const d = parseDate(settings.calendarStart).getUTCDay();
    return addDays(settings.calendarStart, d === 0 ? -6 : 1 - d);
  })();
  for (let w = addDays(first, 7); w <= settings.calendarEnd; w = addDays(w, 7)) if (addDays(w, 4) > todayInSask() && !b.cuts.some((c) => c.date === w)) weeks.push(w);
  return (
    <div className="callout" style={{ marginTop: 16 }}>
      <b>
        {b.credits} prepaid cut{b.credits === 1 ? "" : "s"} not booked yet
      </b>
      {b.queued && <p className="note" style={{ margin: "6px 0 0" }}>On the week 2 list. The first cut is booked automatically when you open the regular season.</p>}
      {b.status === "confirmed" && settings.regularOpen && !b.queued ? (
        <div className="toolbar" style={{ marginTop: 10 }}>
          <select value={week} onChange={(e) => setWeek(e.target.value)}>
            <option value="">Book one for the customer...</option>
            {weeks.map((w) => (
              <option key={w} value={w}>
                Week of {weekLabel(w)}
              </option>
            ))}
          </select>
          <button className="btn btn-dark btn-sm" disabled={!week} onClick={() => act(b.code, { type: "scheduleCredit", week }).then(() => setWeek(""))}>
            Book week
          </button>
        </div>
      ) : (
        !b.queued && <p className="note" style={{ margin: "6px 0 0" }}>{b.status !== "confirmed" ? "Can be booked once payment is confirmed." : "Can be booked once the regular season is open."}</p>
      )}
    </div>
  );
}

/* ---------------- Overview ---------------- */

function Overview({ data, onOpen, onConfirm, onSeason }: { data: Data; onOpen: (c: string) => void; onConfirm: (c: string) => void; onSeason: () => void }) {
  const { bookings, settings } = data;
  const active = bookings.filter((b) => b.status === "pending" || b.status === "confirmed");
  const homes = new Set(active.filter((b) => b.plan === "prebook").map((b) => b.houseNumber)).size;
  const listed = bookings.filter((b) => b.queued && (b.status === "pending" || b.status === "confirmed"));
  const credits = bookings.filter((b) => b.status === "confirmed").reduce((n, b) => n + (b.credits ?? 0), 0);
  const [opening, setOpening] = useState(false);
  async function openSeason() {
    if (
      !confirm(
        `Open the regular season?\n\nWeeks after the opening week go on sale. Pre-booking stays at ${money(settings.prices.prebookResidentialFirst)} until ${settings.homeCap} homes have it, then new homes pay ${money(settings.prices.regularResidential)} a cut.\n\n${listed.filter((b) => b.status === "confirmed").length} paid customer(s) on the week 2 list get their first week booked and emailed.\n\nThis can't be undone from here.`,
      )
    )
      return;
    setOpening(true);
    const res = await fetch("/api/admin/season", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ open: true }) });
    const json = await res.json().catch(() => ({}));
    setOpening(false);
    alert(res.ok ? `Regular season is open. ${json.placed} customer(s) from the list got their first week.${json.notPlaced?.length ? ` ${json.notPlaced.length} couldn't be fitted - check them in Bookings.` : ""}` : json.error ?? "That didn't work.");
    onSeason();
  }
  const pending = bookings.filter((b) => b.status === "pending").sort((a, b) => (a.holdExpiresAt ?? "").localeCompare(b.holdExpiresAt ?? ""));
  const confirmed = bookings.filter((b) => b.status === "confirmed");
  const collected = confirmed.reduce((s, b) => s + b.total, 0);
  const cuts = confirmed.reduce((s, b) => s + b.cuts.length, 0);

  return (
    <>
      <div className="season-card">
        {settings.regularOpen ? (
          <>
            <h2>Regular season is open</h2>
            <p className="note" style={{ margin: 0 }}>
              Opened {settings.regularOpenedAt ? prettyDateTime(settings.regularOpenedAt) : ""}. Pre-booking: {homes} of {settings.homeCap} homes
              {homes < settings.homeCap ? ` - new homes still get ${money(settings.prices.prebookResidentialFirst)} cuts until it's full.` : `. New homes pay ${money(settings.prices.regularResidential)} a cut.`}
            </p>
          </>
        ) : (
          <>
            <h2>
              Pre-booking: {homes} of {settings.homeCap} homes
            </h2>
            <p className="note" style={{ margin: "0 0 10px" }}>
              {homes >= settings.homeCap
                ? `Pre-booking is full. New customers can book at ${money(settings.prices.regularResidential)} and wait on the week 2 list (${listed.length} so far).`
                : "Only the opening week is on sale. Weeks after it open when you open the regular season."}
            </p>
            <button className="btn btn-dark btn-sm" disabled={opening} onClick={openSeason}>
              {opening ? "Opening..." : `Open regular season (${money(settings.prices.regularResidential)} weeks)`}
            </button>
          </>
        )}
      </div>
      <div className="stats">
        <div className="stat">
          <b>
            {homes}/{settings.homeCap}
          </b>
          <span>Pre-booked homes</span>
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
          <b>{credits}</b>
          <span>Prepaid cuts not booked yet</span>
        </div>
        <div className="stat">
          <b>{listed.length}</b>
          <span>Week 2 list</span>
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

      <h2 style={{ fontSize: "1.4rem", marginTop: 30 }}>Next 7 days (confirmed routes)</h2>
      <UpcomingDays data={data} onOpen={onOpen} />
    </>
  );
}

function UpcomingDays({ data, onOpen }: { data: Data; onOpen: (c: string) => void }) {
  const days: string[] = [];
  let d = todayInSask() < data.settings.calendarStart ? data.settings.calendarStart : todayInSask();
  for (let i = 0; i < 40 && days.length < 7; i++) {
    if (data.settings.operatingDays.includes(weekday(d)) || cutsOn(data.bookings, d).length) days.push(d);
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
    if (b.status !== "confirmed") continue;
    for (const c of b.cuts) if (c.serviceDate === date) out.push({ b, c });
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
                  {b.prebooked && <div><span className="badge green">Pre-booked</span></div>}
                  {b.loyalty && <div><span className="badge blue">Loyalty</span></div>}
                  {b.queued && <div><span className="badge amber">Week 2 list</span></div>}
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
                  {b.cuts.length} booked{(b.credits ?? 0) > 0 && ` + ${b.credits} prepaid`}
                  <div className="note">{b.cuts[0] ? `from week of ${weekLabel(b.cuts[0].date)}` : b.queued ? "from week 2" : "-"}</div>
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
          <dt>Yard</dt>
          <dd>
            <select value={b.yard ?? "standard"} onChange={(e) => act(b.code, { type: "yard", yard: e.target.value })}>
              <option value="standard">Standard</option>
              <option value="large">Large (1.5 spots)</option>
            </select>
            <div className="note">Changing it keeps what they paid; it counts for routes now and prices their future bookings.</div>
          </dd>
          <dt>Total</dt>
          <dd>
            {money(b.total)} ({b.plan === "prebook" ? "pre-booking: 2 cuts" : b.plan === "prepaid" ? "prepaid cuts (loyalty)" : "one-time cut"})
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
            {b.status === "expired" && <p className="note" style={{ margin: "8px 0 0" }}>Hold expired. Check the week still has room before confirming.</p>}
          </div>
        )}

        <h3>Cuts</h3>
        <table className="cuts">
          <tbody>
            {b.cuts.map((c) => (
              <tr key={c.date}>
                <td>
                  Week of {weekLabel(c.date, { year: true })}
                  <div className="note">
                    {c.serviceDate ? <b>Day: {prettyDate(c.serviceDate, { weekday: "long", month: "long" })}</b> : "Day not confirmed yet"} ·{" "}
                    {c.priceTier === "prepaid" ? "prepaid ($0)" : `${money(c.total)} · ${c.priceTier === "first" ? "pre-book deal" : c.priceTier}`}
                  </div>
                </td>
                <td>
                  <select value={c.status ?? "scheduled"} onChange={(e) => act(b.code, { type: "cutStatus", date: c.date, status: e.target.value })}>
                    <option value="scheduled">Scheduled</option>
                    <option value="done">Done</option>
                    <option value="missed">Missed</option>
                    <option value="skipped">Skipped</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {(b.credits ?? 0) > 0 && <CreditBox b={b} settings={settings} act={act} />}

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
              Reopen with new hold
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
          <label>Season starts (opening week)</label>
          <input type="date" value={s.calendarStart} onChange={(e) => setS({ ...s, calendarStart: e.target.value })} />
        </div>
        <div className="field">
          <label>Season ends (last work day)</label>
          <input type="date" value={s.calendarEnd} onChange={(e) => setS({ ...s, calendarEnd: e.target.value })} />
        </div>
        <div className="field">
          <label>Pre-booking limit (homes)</label>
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
          <label>Long day warning (minutes)</label>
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
          <label>Pre-booking · homes · per cut ($, 2 cuts)</label>
          <input type="number" min={0} value={s.prices.prebookResidentialFirst} onChange={price("prebookResidentialFirst")} />
        </div>
        <div className="field">
          <label>Pre-booking · business · per cut ($, 2 cuts)</label>
          <input type="number" min={0} value={s.prices.prebookBusiness} onChange={price("prebookBusiness")} />
        </div>
        <div className="field">
          <label>Regular season · homes · per cut ($)</label>
          <input type="number" min={0} value={s.prices.regularResidential} onChange={price("regularResidential")} />
        </div>
        <div className="field">
          <label>Regular season · business · per cut ($)</label>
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
        <div className="field">
          <label>Large yard · extra per cut, regular season homes ($)</label>
          <input type="number" min={0} value={s.prices.largeYardExtra} onChange={price("largeYardExtra")} />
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
