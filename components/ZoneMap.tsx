"use client";

import "leaflet/dist/leaflet.css";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import { HAMLET, MAP_CENTER, type LatLng, type Zone } from "@/lib/zones";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type Props = {
  zones: Zone[];
  height?: number | string;
  editable?: boolean;
  selectedId?: string | null;
  /** Colour group to highlight (zone.code). Other zones fade and the map zooms to the group. */
  highlightCode?: string | null;
  onSelect?: (id: string) => void;
  onChange?: (zones: Zone[]) => void;
};

export function ZoneMap({ zones, height = 460, editable = false, selectedId = null, highlightCode = null, onSelect, onChange }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const LRef = useRef<typeof Leaflet | null>(null);
  const layerGroup = useRef<Leaflet.LayerGroup | null>(null);
  const zonesRef = useRef(zones);
  const handlers = useRef({ onSelect, onChange });
  zonesRef.current = zones;
  handlers.current = { onSelect, onChange };

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (editable) await import("@geoman-io/leaflet-geoman-free");
      if (cancelled || !box.current || mapRef.current) return;
      LRef.current = L;
      const map = L.map(box.current, { center: MAP_CENTER, zoom: 12, scrollWheelZoom: editable, attributionControl: true });
      const satellite = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 19,
        attribution: "Imagery © Esri, Maxar, Earthstar Geographics",
      });
      const labels = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 19,
      });
      const streets = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap contributors",
      });
      satellite.addTo(map);
      labels.addTo(map);
      L.control.layers({ Satellite: satellite, Streets: streets }, { "Place names": labels }, { position: "topright" }).addTo(map);

      L.circleMarker(HAMLET, { radius: 6, color: "#07170d", weight: 2, fillColor: "#f0d98f", fillOpacity: 1 })
        .bindTooltip("Onion Lake: Hwy 17 and 797", { direction: "right", offset: [8, 0] })
        .addTo(map);

      layerGroup.current = L.layerGroup().addTo(map);
      const syncZoom = () => box.current?.classList.toggle("zoomed-in", map.getZoom() >= 12);
      map.on("zoomend", syncZoom);
      mapRef.current = map;
      const all = zonesRef.current.flatMap((z) => z.points);
      if (all.length) map.fitBounds(L.latLngBounds(all as Leaflet.LatLngExpression[]), { padding: [12, 12] });
      syncZoom();
      draw();
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Redraw zones whenever they (or the selection) change.
  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zones, selectedId, highlightCode, editable]);

  // Zoom to the picked area, or the picked colour group, or everything.
  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map || editable) return;
    const pick = selectedId ? zones.filter((z) => z.id === selectedId) : highlightCode ? zones.filter((z) => z.code === highlightCode) : zones;
    const pts = pick.flatMap((z) => z.points);
    if (pts.length) map.flyToBounds(L.latLngBounds(pts as Leaflet.LatLngExpression[]), { padding: [24, 24], duration: 0.6, maxZoom: 15 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, highlightCode]);

  function draw() {
    const L = LRef.current;
    const group = layerGroup.current;
    if (!L || !group) return;
    group.clearLayers();
    for (const z of zonesRef.current) {
      const selected = z.id === selectedId;
      const faded = !editable && highlightCode !== null && z.code !== highlightCode;
      const poly = L.polygon(z.points as Leaflet.LatLngExpression[], {
        color: z.color,
        weight: selected ? 4.5 : faded ? 1 : 2.5,
        opacity: faded ? 0.45 : 1,
        fillColor: z.color,
        fillOpacity: selected ? 0.45 : faded ? 0.06 : 0.28,
      });
      poly.bindTooltip(
        editable
          ? `<b>${escapeHtml(z.code)}: ${escapeHtml(z.name)}</b><br>${z.day === null ? "By appointment" : `${DAYS[z.day]}s`}`
          : `<b>${escapeHtml(z.name)}</b>${z.description ? `<br>${escapeHtml(z.description)}` : ""}`,
        { sticky: true },
      );
      const short = z.name;
      L.marker(poly.getBounds().getCenter(), {
        interactive: false,
        icon: L.divIcon({ className: "zone-tag", html: `<span style="border-color:${z.color}">${escapeHtml(short)}</span>`, iconSize: [0, 0] }),
      }).addTo(group);
      poly.on("click", () => handlers.current.onSelect?.(z.id));
      poly.addTo(group);
      const pm = (poly as unknown as { pm?: { enable: (o: object) => void } }).pm;
      if (editable && selected && pm) {
        pm.enable({ allowSelfIntersection: false, snappable: true, draggable: true });
        const save = () => {
          const ring = (poly.getLatLngs()[0] as Leaflet.LatLng[]).map((ll) => [round(ll.lat), round(ll.lng)] as LatLng);
          handlers.current.onChange?.(zonesRef.current.map((x) => (x.id === z.id ? { ...x, points: ring } : x)));
        };
        poly.on("pm:edit", save);
        poly.on("pm:dragend", save);
      }
    }
  }

  return <div ref={box} className="zone-map" style={{ height }} role="region" aria-label="Map of ASRAN service zones around Onion Lake" />;
}

function round(n: number) {
  return Math.round(n * 1e6) / 1e6;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function dayLabel(day: number | null) {
  return day === null ? "By appointment" : `${DAYS[day]}s`;
}
