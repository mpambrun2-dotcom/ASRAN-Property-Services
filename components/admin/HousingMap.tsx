"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { HOME_STATUS_LABEL, nearestHome, navigateUrl, yardEstimate, type Home, type HomeStatus } from "@/lib/homes";
import { MAP_CENTER, zoneAt, type Zone } from "@/lib/zones";

const STYLE: Record<HomeStatus, { color: string; fill: string; r: number }> = {
  detected: { color: "#ffffff", fill: "#ffffff", r: 5 },
  verified: { color: "#07170d", fill: "#f0c543", r: 6 },
  "not-a-home": { color: "#777", fill: "#555", r: 3 },
};

type Draft = Pick<Home, "houseNumber" | "residentName" | "phone" | "dogs" | "access" | "notes" | "status" | "lat" | "lng" | "yard">;
const toDraft = (h: Home): Draft => ({
  houseNumber: h.houseNumber,
  residentName: h.residentName,
  phone: h.phone,
  dogs: h.dogs,
  access: h.access,
  notes: h.notes,
  status: h.status,
  lat: h.lat,
  lng: h.lng,
  yard: h.yard,
});

export function HousingMap({ zones }: { zones: Zone[] }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const LRef = useRef<typeof Leaflet | null>(null);
  const homeLayer = useRef<Leaflet.LayerGroup | null>(null);
  const pinRef = useRef<Leaflet.Marker | null>(null);
  const meRef = useRef<Leaflet.CircleMarker | null>(null);
  const addMode = useRef(false);

  const [homes, setHomes] = useState<Home[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [adding, setAdding] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [query, setQuery] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const homesRef = useRef<Home[]>([]);
  homesRef.current = homes ?? [];

  async function load() {
    const res = await fetch("/api/admin/homes", { cache: "no-store" });
    if (res.ok) setHomes(((await res.json()) as { homes: Home[] }).homes);
  }
  useEffect(() => {
    load();
  }, []);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !box.current || mapRef.current) return;
      LRef.current = L;
      const map = L.map(box.current, { center: MAP_CENTER, zoom: 12, preferCanvas: true });
      const satellite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 20,
        maxNativeZoom: 19,
        attribution: "Imagery © Esri, Maxar, Earthstar Geographics",
      }).addTo(map);
      const roads = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 20,
        maxNativeZoom: 19,
      });
      const labels = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 20,
        maxNativeZoom: 19,
      }).addTo(map);
      L.control.layers({ Satellite: satellite }, { "Road names": roads, "Place names": labels }, { position: "topright" }).addTo(map);

      const zoneLayer = L.layerGroup().addTo(map);
      for (const z of zones) {
        L.polygon(z.points, { color: z.color, weight: 2, fillOpacity: 0.04, interactive: false }).addTo(zoneLayer);
      }
      if (zones.length) map.fitBounds(L.latLngBounds(zones.flatMap((z) => z.points)), { padding: [10, 10] });

      homeLayer.current = L.layerGroup().addTo(map);

      map.on("click", async (e: Leaflet.LeafletMouseEvent) => {
        if (!addMode.current) return;
        addMode.current = false;
        setAdding(false);
        const res = await fetch("/api/admin/homes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lat: e.latlng.lat, lng: e.latlng.lng, status: "verified" }),
        });
        const json = (await res.json()) as { home?: Home; error?: string };
        if (json.home) {
          setHomes((hs) => [...(hs ?? []), json.home!]);
          pick(json.home);
          setMsg("Home added. Fill in the house number and save.");
        } else setMsg(json.error ?? "Couldn't add the home.");
      });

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

  function pick(h: Home, fly = false) {
    setSelected(h.id);
    setDraft(toDraft(h));
    setMsg(null);
    if (fly) mapRef.current?.setView([h.lat, h.lng], Math.max(mapRef.current.getZoom(), 18));
  }

  // Draw the homes.
  useEffect(() => {
    const L = LRef.current;
    const layer = homeLayer.current;
    if (!ready || !L || !layer || !homes) return;
    layer.clearLayers();
    for (const h of homes) {
      if (h.status === "not-a-home" && !showHidden) continue;
      if (h.id === selected) continue;
      const s = STYLE[h.status];
      L.circleMarker([h.lat, h.lng], { radius: s.r, color: s.color, weight: 2, fillColor: s.fill, fillOpacity: h.status === "detected" ? 0.25 : 0.95 })
        .bindTooltip(h.houseNumber ? `#${h.houseNumber}` : HOME_STATUS_LABEL[h.status], { direction: "top" })
        .on("click", () => pick(h))
        .addTo(layer);
    }
  }, [homes, ready, showHidden, selected]);

  // The selected home gets a draggable pin.
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    pinRef.current?.remove();
    pinRef.current = null;
    if (!ready || !L || !map || !draft || !selected) return;
    const pin = L.marker([draft.lat, draft.lng], {
      draggable: true,
      icon: L.divIcon({ className: "home-pin", html: "<span></span>", iconSize: [26, 26], iconAnchor: [13, 26] }),
    }).addTo(map);
    pin.on("dragend", () => {
      const p = pin.getLatLng();
      setDraft((d) => (d ? { ...d, lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6 } : d));
    });
    pinRef.current = pin;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, ready, draft?.lat, draft?.lng]);

  function startAdd() {
    addMode.current = true;
    setAdding(true);
    setMsg("Tap the map where the home is.");
  }

  function imHere() {
    if (!navigator.geolocation) return setMsg("This device can't share its location.");
    setMsg("Finding you...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const L = LRef.current!;
        const map = mapRef.current!;
        const p: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        meRef.current?.remove();
        meRef.current = L.circleMarker(p, { radius: 8, color: "#fff", weight: 3, fillColor: "#2f7fd8", fillOpacity: 1 }).addTo(map);
        const near = nearestHome(homesRef.current, p);
        if (near && near.metres < 150) {
          pick(near.home, true);
          setMsg(`Closest home is ${Math.round(near.metres)} m away. Check it's the right one, then save.`);
        } else {
          map.setView(p, 18);
          setMsg("No home on the map near you. Use “Add a home” to put this one on the map.");
        }
      },
      () => setMsg("Couldn't get your location. Allow location for this site and try again."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  function search(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim().replace(/^#/, "").toLowerCase();
    if (!q) return;
    const h = homesRef.current.find((x) => x.houseNumber.toLowerCase() === q || x.id.toLowerCase() === q);
    if (h) pick(h, true);
    else setMsg(`No home with number ${query} yet. It may not be checked yet.`);
  }

  async function save(statusOverride?: HomeStatus) {
    if (!draft || !selected) return;
    const body = { ...draft, ...(statusOverride ? { status: statusOverride } : {}) };
    const res = await fetch(`/api/admin/homes/${selected}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = (await res.json()) as { home?: Home; error?: string };
    if (json.home) {
      setHomes((hs) => (hs ?? []).map((h) => (h.id === json.home!.id ? json.home! : h)));
      setDraft(toDraft(json.home));
      setMsg(json.home.status === "not-a-home" ? "Marked as not a home." : "Saved.");
    } else setMsg(json.error ?? "Couldn't save.");
  }

  async function removeAdded() {
    if (!selected || !confirm("Remove this home from the map?")) return;
    const res = await fetch(`/api/admin/homes/${selected}`, { method: "DELETE" });
    if (res.ok) {
      setHomes((hs) => (hs ?? []).filter((h) => h.id !== selected));
      setSelected(null);
      setDraft(null);
      setMsg("Home removed.");
    }
  }

  const current = homes?.find((h) => h.id === selected) ?? null;
  const stats = useMemo(() => {
    const list = (homes ?? []).filter((h) => h.status !== "not-a-home");
    const byZone = new Map<string, { zone: Zone; total: number; checked: number }>();
    let outside = 0;
    for (const h of list) {
      const z = zoneAt(zones, [h.lat, h.lng]);
      if (!z) {
        outside++;
        continue;
      }
      const row = byZone.get(z.id) ?? { zone: z, total: 0, checked: 0 };
      row.total++;
      if (h.status === "verified") row.checked++;
      byZone.set(z.id, row);
    }
    return {
      total: list.length,
      checked: list.filter((h) => h.status === "verified").length,
      outside,
      zones: zones.map((z) => byZone.get(z.id) ?? { zone: z, total: 0, checked: 0 }),
    };
  }, [homes, zones]);
  const zoneOfCurrent = draft ? zoneAt(zones, [draft.lat, draft.lng]) : null;

  return (
    <div className="housing">
      <div className="panel" style={{ padding: 18 }}>
        <div className="toolbar housing-tools">
          <button className="btn btn-gold btn-sm" onClick={imHere}>
            I&apos;m here
          </button>
          <button className={`btn btn-line btn-sm${adding ? " on" : ""}`} onClick={startAdd}>
            Add a home
          </button>
          <form onSubmit={search} className="housing-search">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find house number" aria-label="Find house number" />
            <button className="btn btn-line btn-sm">Find</button>
          </form>
          <label className="check">
            <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> Show “not a home”
          </label>
        </div>
        {msg && <p className="note housing-msg">{msg}</p>}
        <div ref={box} className="housing-map" />
        <p className="note" style={{ marginBottom: 0 }}>
          <span className="dot dot-white" /> Not checked yet <span className="dot dot-gold" /> Checked <span className="dot dot-grey" /> Not a home. Tap a home to open it. Drag the
          pin to move it onto the house.
        </p>
      </div>

      <aside className="panel housing-side">
        {draft && current ? (
          <div>
            <div className="toolbar" style={{ justifyContent: "space-between" }}>
              <h2 style={{ margin: 0 }}>{draft.houseNumber ? `House #${draft.houseNumber}` : "Home"}</h2>
              <button className="btn btn-line btn-sm" onClick={() => (setSelected(null), setDraft(null))}>
                Close
              </button>
            </div>
            <p className="note">
              {zoneOfCurrent ? `${zoneOfCurrent.code}: ${zoneOfCurrent.name}` : "Outside the zones"} · {HOME_STATUS_LABEL[current.status]}
              {current.areaM2 ? ` · building about ${current.areaM2} m²` : " · added by hand"}
            </p>
            <a className="btn btn-line btn-sm" href={navigateUrl(draft)} target="_blank" rel="noreferrer">
              Navigate here
            </a>
            <div className="field">
              <label htmlFor="h-num">House number</label>
              <input id="h-num" value={draft.houseNumber} onChange={(e) => setDraft({ ...draft, houseNumber: e.target.value })} inputMode="numeric" />
            </div>
            <div className="field">
              <label htmlFor="h-name">Registered homeowner</label>
              <input id="h-name" value={draft.residentName} onChange={(e) => setDraft({ ...draft, residentName: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="h-phone">Phone</label>
              <input id="h-phone" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} inputMode="tel" />
            </div>
            <div className="field">
              <label htmlFor="h-yard">Yard size</label>
              <select id="h-yard" value={draft.yard ?? ""} onChange={(e) => setDraft({ ...draft, yard: (e.target.value || undefined) as Draft["yard"] })}>
                <option value="">Estimated: {homes ? (yardEstimate(homes, [current.lat, current.lng], current.id) === "large" ? "Large" : "Standard") : "..."}</option>
                <option value="standard">Standard</option>
                <option value="large">Large (+$10 a cut at the regular price, 1.5 spots on a day)</option>
              </select>
              <div className="hint">Estimated from how much room the home has compared with the subdivision lots. Set it once you&apos;ve seen the yard. Paid cuts keep their price.</div>
            </div>
            <label className="check">
              <input type="checkbox" checked={draft.dogs} onChange={(e) => setDraft({ ...draft, dogs: e.target.checked })} /> Dogs on the property
            </label>
            <div className="field">
              <label htmlFor="h-access">Gate or access</label>
              <input id="h-access" value={draft.access} onChange={(e) => setDraft({ ...draft, access: e.target.value })} placeholder="Gate code, side gate, call first..." />
            </div>
            <div className="field">
              <label htmlFor="h-notes">Notes</label>
              <textarea id="h-notes" rows={3} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
            </div>
            <div className="toolbar">
              <button className="btn btn-gold" onClick={() => save("verified")}>
                Save and mark checked
              </button>
              {current.source === "added" ? (
                <button className="btn btn-line btn-sm" onClick={removeAdded}>
                  Remove
                </button>
              ) : current.status === "not-a-home" ? (
                <button className="btn btn-line btn-sm" onClick={() => save("detected")}>
                  This is a home
                </button>
              ) : (
                <button className="btn btn-line btn-sm" onClick={() => save("not-a-home")}>
                  Not a home
                </button>
              )}
            </div>
          </div>
        ) : (
          <div>
            <h2 style={{ marginTop: 0 }}>Housing map</h2>
            <p className="note">
              Built as we work. Each time you're at a home, tap <b>I&apos;m here</b>, confirm the house number and save. This map belongs to ASRAN.
            </p>
            <div className="housing-stats">
              <div>
                <b>{stats.total}</b>
                <span>homes on the map</span>
              </div>
              <div>
                <b>{stats.checked}</b>
                <span>checked</span>
              </div>
            </div>
            <table className="admin-table compact">
              <thead>
                <tr>
                  <th>Zone</th>
                  <th>Homes</th>
                  <th>Checked</th>
                </tr>
              </thead>
              <tbody>
                {stats.zones.map((r) => (
                  <tr key={r.zone.id}>
                    <td>
                      <span className="dot" style={{ background: r.zone.color }} /> {r.zone.name}
                    </td>
                    <td>{r.total}</td>
                    <td>{r.checked}</td>
                  </tr>
                ))}
                {stats.outside > 0 && (
                  <tr>
                    <td>Outside the zones</td>
                    <td>{stats.outside}</td>
                    <td />
                  </tr>
                )}
              </tbody>
            </table>
            <div className="toolbar" style={{ marginTop: 14 }}>
              <a className="btn btn-line btn-sm" href="/api/admin/homes/export?format=csv">
                Download spreadsheet
              </a>
              <a className="btn btn-line btn-sm" href="/api/admin/homes/export?format=geojson">
                Download map file
              </a>
            </div>
            <p className="note">The map file opens in QGIS, ArcGIS and most other mapping programs.</p>
          </div>
        )}
      </aside>
    </div>
  );
}
