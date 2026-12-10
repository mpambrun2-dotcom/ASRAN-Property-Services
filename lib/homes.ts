import seed from "./homes-seed.json";
import type { LatLng } from "./zones";

/*
 * ASRAN housing map.
 * Every home starts as a "detected" point found from satellite building outlines.
 * As the crew visits, homes get checked: house number, notes, access, and the pin moved onto the right spot.
 * Over the season this becomes ASRAN's own verified map of housing in the service area.
 */

export type HomeStatus = "detected" | "verified" | "not-a-home";

export type Home = {
  id: string;
  lat: number;
  lng: number;
  /** Building footprint size from satellite data (square metres). 0 for homes added by hand. */
  areaM2: number;
  source: "satellite" | "added";
  status: HomeStatus;
  houseNumber: string;
  residentName: string;
  phone: string;
  dogs: boolean;
  access: string;
  notes: string;
  /** Set by the owner. When empty, the size is estimated from how much room the home has (yardEstimate). */
  yard?: YardSize;
  updatedAt: string | null;
};

export type YardSize = "standard" | "large";

/**
 * Standard yards are sized like the clustered subdivisions, where homes are about 60-70 m from their nearest
 * neighbour. A home with more room around it than that is estimated as a large yard (more to cut).
 */
export const STANDARD_SPACING_M = 90;

function metresBetween(a: LatLng, b: LatLng) {
  const kx = 111320 * Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * 110540, (a[1] - b[1]) * kx);
}

/** Estimated yard size at a spot: how far the nearest other home is. `self` = the home at this spot, if any. */
export function yardEstimate(homes: Pick<Home, "id" | "lat" | "lng" | "status">[], p: LatLng, selfId?: string | null): YardSize {
  let near = Infinity;
  for (const h of homes) {
    if (h.status === "not-a-home" || h.id === selfId) continue;
    const m = metresBetween(p, [h.lat, h.lng]);
    if (m < 12 && !selfId) continue; // the pin is on this home itself
    if (m < near) near = m;
  }
  return near <= STANDARD_SPACING_M ? "standard" : "large";
}

/** A home's yard size: the owner's choice, else the estimate. */
export function yardOf(home: Home, homes: Home[]): YardSize {
  return home.yard ?? yardEstimate(homes, [home.lat, home.lng], home.id);
}

export const HOME_STATUS_LABEL: Record<HomeStatus, string> = {
  detected: "Not checked yet",
  verified: "Checked",
  "not-a-home": "Not a home",
};

export function blankHome(id: string, lat: number, lng: number, source: Home["source"], areaM2 = 0): Home {
  return { id, lat, lng, areaM2, source, status: "detected", houseNumber: "", residentName: "", phone: "", dogs: false, access: "", notes: "", updatedAt: null };
}

/** The starting set: one point per home-sized building found in the zones. */
export function seedHomes(): Home[] {
  return (seed as [number, number, number][]).map(([lat, lng, a], i) => blankHome(`H${String(i + 1).padStart(4, "0")}`, lat, lng, "satellite", a));
}

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/** Only the fields the owner may change. */
export function sanitizeHomePatch(input: unknown): Partial<Home> | null {
  if (!input || typeof input !== "object") return null;
  const b = input as Record<string, unknown>;
  const out: Partial<Home> = {};
  if (b.status === "detected" || b.status === "verified" || b.status === "not-a-home") out.status = b.status;
  if ("houseNumber" in b) out.houseNumber = clip(b.houseNumber, 20).replace(/^#+/, "");
  if ("residentName" in b) out.residentName = clip(b.residentName, 80);
  if ("phone" in b) out.phone = clip(b.phone, 30);
  if ("dogs" in b) out.dogs = b.dogs === true;
  if ("access" in b) out.access = clip(b.access, 300);
  if ("notes" in b) out.notes = clip(b.notes, 1000);
  if (b.yard === "standard" || b.yard === "large") out.yard = b.yard;
  if (typeof b.lat === "number" && typeof b.lng === "number" && Math.abs(b.lat - 53.7) < 0.5 && Math.abs(b.lng + 110) < 0.6) {
    out.lat = Math.round(b.lat * 1e6) / 1e6;
    out.lng = Math.round(b.lng * 1e6) / 1e6;
  }
  return out;
}

export function navigateUrl(h: { lat: number; lng: number }) {
  return `https://www.google.com/maps/dir/?api=1&destination=${h.lat},${h.lng}`;
}

/** Nearest home to a point, in metres. */
export function nearestHome(homes: Home[], p: LatLng): { home: Home; metres: number } | null {
  let best: { home: Home; metres: number } | null = null;
  const kx = 111320 * Math.cos((p[0] * Math.PI) / 180);
  for (const h of homes) {
    if (h.status === "not-a-home") continue;
    const m = Math.hypot((h.lat - p[0]) * 110540, (h.lng - p[1]) * kx);
    if (!best || m < best.metres) best = { home: h, metres: m };
  }
  return best;
}
