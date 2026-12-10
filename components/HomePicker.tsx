"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { MAP_CENTER, zoneAt, type Zone } from "@/lib/zones";

export type Pin = { homeId: string | null; lat: number; lng: number; yard: "standard" | "large" };
/** [id, lat, lng, yard: "s" standard | "l" large] */
type HomePoint = [string, number, number, string?];
const STANDARD_SPACING_M = 90; // same rule as lib/homes.ts

const SNAP_METRES = 60;

function nearest(homes: HomePoint[], lat: number, lng: number) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180);
  let best: { h: HomePoint; m: number } | null = null;
  for (const h of homes) {
    const m = Math.hypot((h[1] - lat) * 110540, (h[2] - lng) * kx);
    if (!best || m < best.m) best = { h, m };
  }
  return best;
}

/** Customer taps their house. The pin snaps onto the nearest mapped home. */
export function HomePicker({ zones, value, onChange }: { zones: Zone[]; value: Pin | null; onChange: (pin: Pin, zone: Zone | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const LRef = useRef<typeof Leaflet | null>(null);
  const pinRef = useRef<Leaflet.Marker | null>(null);
  const homesRef = useRef<HomePoint[]>([]);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const [msg, setMsg] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  function place(lat: number, lng: number) {
    const near = nearest(homesRef.current, lat, lng);
    const snapped = near && near.m <= SNAP_METRES;
    const pin: Pin = snapped
      ? { homeId: near!.h[0], lat: near!.h[1], lng: near!.h[2], yard: near!.h[3] === "l" ? "large" : "standard" }
      : { homeId: null, lat, lng, yard: near && near.m <= STANDARD_SPACING_M ? "standard" : "large" };
    const zone = zoneAt(zones, [pin.lat, pin.lng]);
    setMsg(
      snapped
        ? `Got it. Pin placed on your house${zone ? ` in ${zone.code}: ${zone.name}` : ""}. Tap again if it's the wrong one.`
        : "We didn't find a house right there, so we put the pin where you tapped. Zoom in and tap the roof of your house if you can.",
    );
    changeRef.current(pin, zone);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      const res = await fetch("/api/homes").catch(() => null);
      if (res?.ok) homesRef.current = ((await res.json()) as { homes: HomePoint[] }).homes;
      if (cancelled || !box.current || mapRef.current) return;
      LRef.current = L;
      const map = L.map(box.current, { center: MAP_CENTER, zoom: 12, scrollWheelZoom: false, tapTolerance: 20 });
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 20,
        maxNativeZoom: 19,
        attribution: "Imagery © Esri, Maxar, Earthstar Geographics",
      }).addTo(map);
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}", { maxZoom: 20, maxNativeZoom: 19 }).addTo(map);
      for (const z of zones) L.polygon(z.points, { color: z.color, weight: 2, fillOpacity: 0.06, interactive: false }).addTo(map);
      if (zones.length) map.fitBounds(L.latLngBounds(zones.flatMap((z) => z.points)), { padding: [8, 8] });
      map.on("click", (e: Leaflet.LeafletMouseEvent) => {
        if (map.getZoom() < 15) {
          map.setView(e.latlng, Math.min(map.getZoom() + 3, 17));
          setMsg("Zoom in until you can see your house, then tap its roof.");
          return;
        }
        place(e.latlng.lat, e.latlng.lng);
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

  useEffect(() => {
    const L = LRef.current;
    const map = mapRef.current;
    pinRef.current?.remove();
    pinRef.current = null;
    if (!ready || !L || !map || !value) return;
    pinRef.current = L.marker([value.lat, value.lng], {
      icon: L.divIcon({ className: "home-pin", html: "<span></span>", iconSize: [26, 26], iconAnchor: [13, 26] }),
      interactive: false,
    }).addTo(map);
  }, [value, ready]);

  function useLocation() {
    if (!navigator.geolocation) return setMsg("Your device can't share its location. Tap your house on the map instead.");
    setMsg("Finding you...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        mapRef.current?.setView([pos.coords.latitude, pos.coords.longitude], 18);
        place(pos.coords.latitude, pos.coords.longitude);
      },
      () => setMsg("Couldn't get your location. Tap your house on the map instead."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  return (
    <div>
      <div ref={box} className="home-picker" />
      <div className="home-picker-bar">
        <button type="button" className="btn btn-line btn-sm" onClick={useLocation}>
          I&apos;m at home now
        </button>
        <span className="hint" style={{ margin: 0 }}>
          {msg ?? "Tap the map to zoom in, then tap the roof of your house."}
        </span>
      </div>
    </div>
  );
}
