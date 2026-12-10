"use client";

import "leaflet/dist/leaflet.css";
import { useCallback, useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { fmtHours, type DayPlan, type Stop } from "@/lib/planner";
import { addDays, prettyDate } from "@/lib/pricing";
import type { Zone } from "@/lib/zones";

type Schedule = {
  week: string;
  today: string;
  days: DayPlan[];
  settings: { minutesPerHome: number; maxDayMinutes: number; dailyCapacity: number; homeBase: [number, number] };
};

const TARGET_MINUTES = 8 * 60;
const nav = (s: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`;

export function RoutesView({ zones }: { zones: Zone[] }) {
  const [week, setWeek] = useState<string | null>(null);
  const [data, setData] = useState<Schedule | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const zoneById = new Map(zones.map((z) => [z.id, z]));

  const load = useCallback(async (w: string | null) => {
    const res = await fetch(`/api/admin/schedule${w ? `?week=${w}` : ""}`, { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as Schedule;
    setData(json);
    setWeek(json.week);
    setDay((d) => (d && json.days.some((x) => x.date === d) ? d : (json.days.find((x) => x.date >= json.today)?.date ?? json.days[0]?.date ?? null)));
  }, []);

  useEffect(() => {
    load(null);
  }, [load]);

  const [msg, setMsg] = useState<string | null>(null);
  async function dayAction(date: string, action: "confirm" | "unconfirm" | "rain") {
    const label = prettyDate(date, { weekday: "long", month: "long", day: "numeric" });
    const ask =
      action === "confirm"
        ? `Confirm ${label}? The day locks and its paid customers are emailed their cut day now.`
        : action === "rain"
          ? `Call ${label} a rain day? Its homes move to the next day, that day's homes to the day after, and so on. Customers who were told a day get an email with their new day.`
          : `Open ${label} again? Customers keep the email they already got.`;
    if (!confirm(ask)) return;
    setBusy(date);
    setMsg(null);
    const res = await fetch("/api/admin/schedule/day", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date, action }) });
    const d = (await res.json()) as { error?: string; homes?: number; emailed?: number; moved?: number; lastDay?: string };
    setBusy(null);
    if (!res.ok) setMsg(d.error ?? "That didn't work.");
    else if (action === "confirm") setMsg(`${label} confirmed: ${d.homes} homes, ${d.emailed} emails sent.`);
    else if (action === "rain") setMsg(`Rain day set. ${d.moved} cuts moved over one day (through ${d.lastDay ? prettyDate(d.lastDay) : "the week"}), ${d.emailed} customers emailed.`);
    else setMsg(`${label} is open again.`);
    await load(week);
  }

  async function mark(s: Stop, status: Stop["status"]) {
    setBusy(s.key);
    await fetch(`/api/admin/bookings/${s.code}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "cutStatus", date: s.usualDate, status }),
    });
    await load(week);
    setBusy(null);
  }

  if (!data) return <p>Loading routes...</p>;
  const current = data.days.find((d) => d.date === day) ?? null;
  const next = current?.stops.find((s) => s.status === "scheduled") ?? null;
  const doneCount = current?.stops.filter((s) => s.status === "done").length ?? 0;

  return (
    <div className="routes">
      <div className="toolbar" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <h2 style={{ margin: 0 }}>Week of {prettyDate(data.week, { year: "numeric" })}</h2>
        <div className="toolbar">
          <button className="btn btn-line btn-sm" onClick={() => load(addDays(data.week, -7))}>
            Previous week
          </button>
          <button className="btn btn-line btn-sm" onClick={() => load(null)}>
            This week
          </button>
          <button className="btn btn-line btn-sm" onClick={() => load(addDays(data.week, 7))}>
            Next week
          </button>
        </div>
      </div>
      <p className="note">
        Homes start on their zone&apos;s usual day and the system groups the closest homes. A day holds {data.settings.dailyCapacity} homes or {fmtHours(data.settings.maxDayMinutes)};
        extra homes go to a nearby lighter day, and Saturday/Sunday only take overflow. Days stay open until you confirm them, so they keep filling, even on the day.
      </p>
      {data.days
        .filter((d) => d.readyToConfirm)
        .map((d) => (
          <div className="day-alert" key={d.date} role="alert">
            <span>
              <b>{prettyDate(d.date, { weekday: "long", month: "long", day: "numeric" })} is full</b> ({d.paidHomes} paid homes). Check the route, then confirm it so those
              customers get their day.
            </span>
            <button className="btn btn-gold btn-sm" disabled={busy === d.date} onClick={() => dayAction(d.date, "confirm")}>
              Confirm {prettyDate(d.date)}
            </button>
          </div>
        ))}
      {msg && <p className="note" style={{ fontWeight: 700 }}>{msg}</p>}

      <div className="week-strip">
        {data.days.map((d) => {
          const pct = Math.min(100, (d.totalMinutes / data.settings.maxDayMinutes) * 100);
          const movedIn = d.stops.filter((s) => s.moved).length;
          return (
            <button key={d.date} className={`week-day${d.date === day ? " on" : ""}${d.over ? " over" : ""}${d.overflow ? " overflow" : ""}${d.rain ? " rain" : ""}`} onClick={() => setDay(d.date)}>
              <b>{prettyDate(d.date)}</b>
              <span className="wd-homes">
                {d.rain ? "Rain day" : `${d.homes} / ${data.settings.dailyCapacity} homes`}
              </span>
              <span className="hours-bar" aria-hidden="true">
                <i style={{ width: `${pct}%` }} className={d.totalMinutes > TARGET_MINUTES ? "long" : ""} />
                <em style={{ left: `${(TARGET_MINUTES / data.settings.maxDayMinutes) * 100}%` }} />
              </span>
              <span className="wd-hours">{d.homes ? `about ${fmtHours(d.totalMinutes)}` : "No homes"}</span>
              <span className="wd-tags">
                {d.overflow && <span className="badge grey">Overflow</span>}
                {d.confirmed && <span className="badge green">Confirmed</span>}
                {d.readyToConfirm && <span className="badge amber">Full: confirm</span>}
                {movedIn > 0 && <span className="badge blue">{movedIn} moved in</span>}
                {d.over && <span className="badge red">Over</span>}
              </span>
            </button>
          );
        })}
      </div>

      {current && (
        <div className="day-plan">
          <div className="panel" style={{ padding: 16 }}>
            <RouteMap stops={current.stops} base={data.settings.homeBase} zones={zones} focus={next?.key ?? null} />
          </div>
          <div className="panel day-list">
            <div className="toolbar" style={{ justifyContent: "space-between" }}>
              <div>
                <h3 style={{ margin: 0 }}>{prettyDate(current.date, { year: "numeric" })}</h3>
                <p className="note" style={{ margin: "4px 0 0" }}>
                  {current.homes} homes · cutting {fmtHours(current.cutMinutes)} · driving about {fmtHours(current.driveMinutes)} ({current.km} km) ·{" "}
                  <b>{fmtHours(current.totalMinutes)} total</b>
                  {current.rain ? " · rain day" : current.confirmed ? " · confirmed" : " · open, still filling"}
                </p>
                {!current.rain && current.date >= data.today && (
                  <div className="toolbar" style={{ marginTop: 8, flexWrap: "wrap" }}>
                    {!current.confirmed ? (
                      <button className="btn btn-gold btn-sm" disabled={busy === current.date || current.paidHomes === 0} onClick={() => dayAction(current.date, "confirm")}>
                        Confirm day{current.paidHomes < data.settings.dailyCapacity ? ` (${current.paidHomes} homes)` : ""}
                      </button>
                    ) : (
                      <button className="btn btn-line btn-sm" disabled={busy === current.date} onClick={() => dayAction(current.date, "unconfirm")}>
                        Undo confirm
                      </button>
                    )}
                    <button className="btn btn-line btn-sm" disabled={busy === current.date} onClick={() => dayAction(current.date, "rain")}>
                      Rain day
                    </button>
                  </div>
                )}
              </div>
              {next && (
                <a className="btn btn-gold" href={nav(next)} target="_blank" rel="noreferrer">
                  Next stop: #{next.houseNumber}
                </a>
              )}
            </div>
            {current.homes > 0 && (
              <p className="note">
                {doneCount} of {current.homes} done. Start from home base, go to stop 1, and work back toward Sesame Street.
              </p>
            )}
            {current.homes === 0 ? (
              <p className="empty">No homes booked for this day yet.</p>
            ) : (
              <ol className="stops">
                {current.stops.map((s, i) => {
                  const z = zoneById.get(s.zoneId);
                  return (
                    <li key={s.key} className={`stop ${s.status}${next?.key === s.key ? " next" : ""}`}>
                      <span className="stop-n" style={{ background: z?.color ?? "#888" }}>
                        {i + 1}
                      </span>
                      <div className="stop-body">
                        <div className="stop-head">
                          <b>#{s.houseNumber}</b> {s.homeownerName !== s.name ? `${s.homeownerName} (booked by ${s.name})` : s.name}
                          <span className="stop-zone">{z ? z.name : ""}</span>
                        </div>
                        <div className="stop-tags">
                          {s.moved && <span className="badge blue">Moved from {prettyDate(s.usualDate)}</span>}
                          {s.dogs && <span className="badge amber">Dogs</span>}
                          {s.addons.trim && <span className="badge grey">Trim</span>}
                          {s.addons.blow && <span className="badge grey">Blow</span>}
                          {!s.paid && <span className="badge red">Not paid</span>}
                          {s.status === "done" && <span className="badge green">Done</span>}
                          {s.status === "missed" && <span className="badge red">Missed</span>}
                        </div>
                        {(s.access || s.directions) && <div className="stop-note">{[s.access, s.directions].filter(Boolean).join(" · ")}</div>}
                        <div className="stop-actions">
                          <a className="btn btn-line btn-sm" href={nav(s)} target="_blank" rel="noreferrer">
                            Navigate
                          </a>
                          {s.phone && (
                            <a className="btn btn-line btn-sm" href={`tel:${s.phone.replace(/[^\d+]/g, "")}`}>
                              Call
                            </a>
                          )}
                          {s.status !== "done" ? (
                            <button className="btn btn-gold btn-sm" disabled={busy === s.key} onClick={() => mark(s, "done")}>
                              Done
                            </button>
                          ) : (
                            <button className="btn btn-line btn-sm" disabled={busy === s.key} onClick={() => mark(s, "scheduled")}>
                              Undo
                            </button>
                          )}
                          {s.status === "scheduled" && (
                            <button className="btn btn-line btn-sm" disabled={busy === s.key} onClick={() => mark(s, "missed")}>
                              Couldn&apos;t cut
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function RouteMap({ stops, base, zones, focus }: { stops: Stop[]; base: [number, number]; zones: Zone[]; focus: string | null }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const LRef = useRef<typeof Leaflet | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !box.current || mapRef.current) return;
      LRef.current = L;
      const map = L.map(box.current, { center: base, zoom: 11 });
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 20,
        maxNativeZoom: 19,
        attribution: "Imagery © Esri, Maxar, Earthstar Geographics",
      }).addTo(map);
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}", { maxZoom: 20, maxNativeZoom: 19 }).addTo(map);
      for (const z of zones) L.polygon(z.points, { color: z.color, weight: 1.5, fillOpacity: 0.03, interactive: false }).addTo(map);
      layer.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setReady(true);
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map || !layer.current) return;
    layer.current.clearLayers();
    const colour = new Map(zones.map((z) => [z.id, z.color]));
    const path: [number, number][] = [base, ...stops.map((s) => [s.lat, s.lng] as [number, number]), base];
    if (stops.length) L.polyline(path, { color: "#f0d98f", weight: 3, dashArray: "6 6", opacity: 0.9 }).addTo(layer.current);
    L.marker(base, { icon: L.divIcon({ className: "base-pin", html: "<span>Home</span>", iconSize: [0, 0] }) }).addTo(layer.current);
    stops.forEach((s, i) => {
      L.marker([s.lat, s.lng], {
        icon: L.divIcon({
          className: `stop-pin${s.status === "done" ? " done" : ""}${s.key === focus ? " next" : ""}`,
          html: `<span style="background:${colour.get(s.zoneId) ?? "#888"}">${i + 1}</span>`,
          iconSize: [0, 0],
        }),
      })
        .bindTooltip(`${i + 1}. #${s.houseNumber} ${s.name}`)
        .addTo(layer.current!);
    });
    map.invalidateSize();
    map.fitBounds(L.latLngBounds(path), { padding: [30, 30], maxZoom: 15 });
  }, [stops, ready, base, zones, focus]);

  return <div ref={box} className="route-map" />;
}
