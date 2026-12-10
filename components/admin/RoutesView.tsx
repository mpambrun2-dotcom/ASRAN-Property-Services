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
  unplaced: Stop[];
  pending: number;
  movedFrom: Record<string, string>;
  settings: { minutesPerHome: number; maxDayMinutes: number; dailyCapacity: number; homeBase: [number, number] };
};

const TARGET_MINUTES = 8 * 60;
const nav = (s: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`;

export function RoutesView({ zones, focus, onChanged }: { zones: Zone[]; focus?: string | null; onChanged?: () => void }) {
  const [week, setWeek] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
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
    load(focus ?? null).then(() => focus && setDay(focus));
  }, [load, focus]);

  async function dayAction(action: "confirm" | "rain", d: DayPlan) {
    const label = prettyDate(d.date, { weekday: "long", month: "long" });
    const ask =
      action === "confirm"
        ? `Confirm ${label}?\n\n${d.homes} homes, about ${fmtHours(d.totalMinutes)}.\nThis locks the day and emails all ${d.homes} customers their cut day.`
        : `Rain day on ${label}?\n\nThis day's homes move to the next day, and every confirmed day right after it slides over one day too (weekends included). All those customers get an email with their new day.`;
    if (!confirm(ask)) return;
    setBusy(`${action}:${d.date}`);
    setMsg(null);
    const res = await fetch("/api/admin/schedule", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, date: d.date }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) setMsg({ ok: false, text: json.error ?? "That didn't work. Try again." });
    else
      setMsg({
        ok: true,
        text: action === "confirm" ? `${label} confirmed. ${json.emailed} of ${json.homes} customers emailed.` : `Rain day done. ${json.moved} homes moved, ${json.emailed} customers emailed.`,
      });
    await load(week);
    onChanged?.();
    setBusy(null);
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
        Only paid homes are routed. Each week, the closest homes are grouped into days of up to {data.settings.dailyCapacity} homes. Hours are an estimate
        (cutting plus driving) and don&apos;t limit a day. Days stay flexible until you <b>Confirm</b> them. Confirming emails those customers. A day that isn&apos;t full is confirmed and emailed automatically at 6 PM the evening before, and it keeps taking homes (emailed right away) until it has {data.settings.dailyCapacity}. Saturday and
        Sunday are only used for overflow and rain.
        {data.pending > 0 && ` ${data.pending} unpaid booking(s) this week aren't routed until they pay.`}
      </p>
      {msg && <div className={`banner ${msg.ok ? "info" : "warn"}`}>{msg.text}</div>}
      {data.unplaced.length > 0 && (
        <div className="banner warn">
          <b>{data.unplaced.length} paid home(s) don&apos;t fit this week, even with the weekend:</b> {data.unplaced.map((s) => `#${s.houseNumber} ${s.name}`).join(", ")}.
          Contact them to move their cut.
        </div>
      )}

      <div className="week-strip">
        {data.days.map((d) => {
          const pct = Math.min(100, (d.totalMinutes / data.settings.maxDayMinutes) * 100);
          const needs = !d.locked && !d.closed && d.homes > 0 && d.full;
          return (
            <button key={d.date} className={`week-day${d.date === day ? " on" : ""}${d.over ? " over" : ""}${needs ? " needs" : ""}`} onClick={() => setDay(d.date)}>
              <b>
                {prettyDate(d.date)}
                {d.kind === "overflow" && " (overflow)"}
              </b>
              <span className="wd-homes">
                {d.homes} homes · {d.spots} / {data.settings.dailyCapacity} spots
              </span>
              <span className="hours-bar" aria-hidden="true">
                <i style={{ width: `${pct}%` }} className={d.totalMinutes > TARGET_MINUTES ? "long" : ""} />
                <em style={{ left: `${(TARGET_MINUTES / data.settings.maxDayMinutes) * 100}%` }} />
              </span>
              <span className="wd-hours">{d.homes ? `about ${fmtHours(d.totalMinutes)}` : "No homes"}</span>
              <span className="wd-tags">
                {d.rain ? (
                  <span className="badge blue">Rained out</span>
                ) : d.locked ? (
                  <span className="badge green">Confirmed</span>
                ) : d.closed ? (
                  <span className="badge grey">Past</span>
                ) : needs ? (
                  <span className="badge red">Full - confirm</span>
                ) : d.homes > 0 ? (
                  <span className="badge amber">Planned</span>
                ) : null}
                {data.movedFrom[d.date] && <span className="badge blue">Rain: from {prettyDate(data.movedFrom[d.date])}</span>}
                {d.long && <span className="badge amber">Long day</span>}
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
                  {current.homes} homes ({current.spots} of {data.settings.dailyCapacity} spots) · cutting {fmtHours(current.cutMinutes)} · driving about {fmtHours(current.driveMinutes)} ({current.km} km) ·{" "}
                  <b>{fmtHours(current.totalMinutes)} total</b>
                  {current.locked ? " · confirmed, customers emailed" : " · not confirmed yet, may still change"}
                </p>
              </div>
              <div className="toolbar">
                {!current.locked && !current.closed && current.homes > 0 && (
                  <button className={`btn ${current.full ? "btn-gold" : "btn-dark"}`} disabled={!!busy} onClick={() => dayAction("confirm", current)}>
                    {busy === `confirm:${current.date}` ? "Confirming..." : `Confirm ${prettyDate(current.date)} & email ${current.homes} customers`}
                  </button>
                )}
                {current.locked && current.date >= data.today && (
                  <button className="btn btn-line" disabled={!!busy} onClick={() => dayAction("rain", current)}>
                    {busy === `rain:${current.date}` ? "Moving..." : "Rain day - push everything one day"}
                  </button>
                )}
                {next && current.locked && (
                  <a className="btn btn-gold" href={nav(next)} target="_blank" rel="noreferrer">
                    Next stop: #{next.houseNumber}
                  </a>
                )}
              </div>
            </div>
            {current.homes > 0 && (
              <p className="note">
                {doneCount} of {current.homes} done. Start from home base, go to stop 1 (the farthest home), and work back toward home.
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
                          {s.moved && <span className="badge blue">Booked for week of {prettyDate(s.usualDate)}</span>}
                          {s.large && <span className="badge blue">Large yard</span>}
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
