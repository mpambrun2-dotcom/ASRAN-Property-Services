// Service zones around Onion Lake Cree Nation (Alberta / Saskatchewan border).
// These are DRAFT shapes placed from public reference points. Ray reshapes them in /admin -> Zones,
// and the saved version (stored with the season settings) replaces these defaults.

export type LatLng = [number, number];

export type Zone = {
  id: string;
  /** Colour name customers pick from, e.g. "Red", "Light blue", "Teal". Every zone has its own colour. */
  code: string;
  name: string;
  color: string;
  /** Planned service day: 0 = Sunday ... 6 = Saturday. null = by appointment. */
  day: number | null;
  description: string;
  points: LatLng[];
  /** Owner-only: approximate number of homes in the zone (from building data and close-up checks). */
  homeEstimate?: number;
};

/** Onion Lake hamlet, Highway 17 at Highway 797 / 641 (public gazetteer point). */
export const MAP_CENTER: LatLng = [53.70, -109.94];
export const HAMLET: LatLng = [53.7175, -110.0019];

export const ZONE_COLORS = ["#e03c3c", "#2f7fd8", "#1d3f8f", "#79c3ee", "#3f9a4a", "#e8892b", "#8a54b8", "#f2d02c", "#ec6fb3", "#8b5a2b", "#1fa39a", "#a6d93f", "#8e2343", "#ff7f62", "#6b7d1f", "#b9a3f0", "#f4f4f4"];

// Zones follow the ASRAN 2027 Business Plan, section 9.1 (colour-coded zone booking system),
// updated Dec 2026 so every zone has its own colour (the Yellow 1-10 road zones became separate colours),
// with local area names supplied by Ray. Home estimates come from building footprint data,
// Natural Resources Canada reserve boundaries and close-up satellite checks (Dec 2026).
export const DEFAULT_ZONES: Zone[] = [
  {
    id: "sesame",
    code: "Red",
    name: "Sesame Street area",
    color: "#e03c3c",
    day: 5,
    description: "The Sesame Street and Cardinal's store area.",
    homeEstimate: 93,
    points: [
      [53.655, -109.985],
      [53.655, -109.93],
      [53.6345, -109.93],
      [53.6345, -109.985],
    ],
  },
  {
    id: "sub1",
    code: "Blue",
    name: "1st Subdivision",
    color: "#2f7fd8",
    day: 2,
    description: "Homes in the 1st Subdivision.",
    homeEstimate: 46,
    points: [
      [53.7335, -109.9575],
      [53.7335, -109.9455],
      [53.7255, -109.9455],
      [53.7255, -109.9575],
    ],
  },
  {
    id: "sub2",
    code: "Blue",
    name: "2nd Subdivision",
    color: "#2f7fd8",
    day: 2,
    description: "Homes in the 2nd Subdivision.",
    homeEstimate: 20,
    points: [
      [53.7365, -109.9455],
      [53.7365, -109.937],
      [53.7295, -109.937],
      [53.7295, -109.9455],
    ],
  },
  {
    id: "sub3",
    code: "Blue",
    name: "3rd Subdivision",
    color: "#2f7fd8",
    day: 2,
    description: "Homes in the 3rd Subdivision.",
    homeEstimate: 76,
    points: [
      [53.7495, -109.9515],
      [53.7495, -109.9355],
      [53.7365, -109.9355],
      [53.7365, -109.9515],
    ],
  },
  {
    id: "eastside",
    code: "Green",
    name: "East Side",
    color: "#3f9a4a",
    day: 4,
    description: "Homes around the East Side Store and the rest of the East Side.",
    homeEstimate: 138,
    points: [
      [53.7, -109.905],
      [53.7, -109.8],
      [53.665, -109.8],
      [53.665, -109.905],
    ],
  },
  {
    id: "central",
    code: "Orange",
    name: "Central",
    color: "#e8892b",
    day: 1,
    description: "The Central area at Highway 17 and 797.",
    homeEstimate: 105,
    points: [
      [53.7225, -110.0105],
      [53.7225, -109.972],
      [53.709, -109.972],
      [53.706, -109.99],
      [53.706, -110.0105],
    ],
  },
  {
    id: "chieftaylor",
    code: "Orange",
    name: "Chief Taylor",
    color: "#e8892b",
    day: 1,
    description: "Homes around Chief Taylor along the main road.",
    homeEstimate: 62,
    points: [
      [53.7225, -109.972],
      [53.7225, -109.94],
      [53.704, -109.94],
      [53.704, -109.972],
      [53.709, -109.972],
    ],
  },
  {
    id: "northmolson",
    code: "Blue",
    name: "North Molson Road",
    color: "#2f7fd8",
    day: 2,
    description: "Homes along North Molson Road, north and south, just west of the subdivisions.",
    homeEstimate: 33,
    points: [
      [53.77, -109.974],
      [53.77, -109.952],
      [53.7495, -109.9515],
      [53.7335, -109.9515],
      [53.7335, -109.9575],
      [53.7225, -109.9575],
      [53.7225, -109.974],
    ],
  },
  {
    id: "tulliby",
    code: "Orange",
    name: "Tulliby Road",
    color: "#e8892b",
    day: 1,
    description: "Homes along Tulliby Road up to the houses below Garson Lake.",
    homeEstimate: 20,
    points: [
      [53.729, -110.1],
      [53.729, -110.0105],
      [53.712, -110.0105],
      [53.712, -110.1],
    ],
  },
  {
    id: "belly",
    code: "Purple",
    name: "Belly Road",
    color: "#9b5de5",
    day: 3,
    description: "Homes along Belly Road on the Alberta side.",
    homeEstimate: 34,
    points: [
      [53.712, -110.075],
      [53.712, -110.0125],
      [53.636, -110.0125],
      [53.636, -110.075],
    ],
  },
  {
    id: "meridian",
    code: "Purple",
    name: "Meridian",
    color: "#9b5de5",
    day: 3,
    description: "Homes along Meridian (Highway 17) from the intersection south to the bridge.",
    homeEstimate: 46,
    points: [
      [53.706, -110.0125],
      [53.706, -109.99],
      [53.7, -109.982],
      [53.62, -109.982],
      [53.62, -110.0125],
    ],
  },
  {
    id: "eastcentral",
    code: "Purple",
    name: "East Central Highway",
    color: "#9b5de5",
    day: 3,
    description: "Homes along the East Central Highway.",
    homeEstimate: 41,
    points: [
      [53.7225, -109.94],
      [53.7225, -109.905],
      [53.694, -109.905],
      [53.694, -109.95],
      [53.704, -109.95],
      [53.704, -109.94],
    ],
  },
  {
    id: "chiefarea",
    code: "Green",
    name: "Chief area",
    color: "#3f9a4a",
    day: 4,
    description: "The homes along the way to the lake.",
    homeEstimate: 28,
    points: [
      [53.735, -109.905],
      [53.735, -109.84],
      [53.7, -109.84],
      [53.7, -109.905],
    ],
  },
  {
    id: "southcentral",
    code: "Purple",
    name: "To Cardinals Road",
    color: "#9b5de5",
    day: 3,
    description: "Homes along To Cardinals Road, from Chief Taylor all the way down to Sesame Street.",
    homeEstimate: 70,
    points: [
      [53.704, -109.972],
      [53.704, -109.95],
      [53.694, -109.95],
      [53.694, -109.905],
      [53.655, -109.905],
      [53.655, -109.982],
      [53.7, -109.982],
      [53.706, -109.99],
      [53.709, -109.972],
    ],
  },
  {
    id: "harlandturnoff",
    code: "Red",
    name: "Harland turn off",
    color: "#e03c3c",
    day: 5,
    description: "Homes around the Harland turn off.",
    homeEstimate: 57,
    points: [
      [53.665, -109.905],
      [53.665, -109.8],
      [53.6425, -109.8],
      [53.6425, -109.93],
      [53.655, -109.93],
      [53.655, -109.905],
    ],
  },
  {
    id: "harlandroad",
    code: "Red",
    name: "Harland Road",
    color: "#e03c3c",
    day: 5,
    description: "Homes on the north side of Harland Road.",
    homeEstimate: 9,
    points: [
      [53.6425, -109.93],
      [53.6425, -109.8],
      [53.6345, -109.8],
      [53.6345, -109.93],
    ],
  },
  {
    id: "trackarea",
    code: "Blue",
    name: "Pow Wow Road",
    color: "#2f7fd8",
    day: 2,
    description: "Homes along Pow Wow Road, by the pow wow and rodeo grounds west of North Molson Road.",
    homeEstimate: 12,
    points: [
      [53.752, -110.0055],
      [53.752, -109.985],
      [53.734, -109.985],
      [53.734, -110.0055],
    ],
  },
];

/** Point-in-polygon (ray casting). Used to tell which zone a pin falls in. */
export function zoneAt(zones: Zone[], p: LatLng): Zone | null {
  for (const z of zones) {
    let inside = false;
    const pts = z.points;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [yi, xi] = pts[i];
      const [yj, xj] = pts[j];
      if (yi > p[0] !== yj > p[0] && p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) return z;
  }
  return null;
}

export function sanitizeZones(input: unknown): Zone[] | null {
  if (!Array.isArray(input)) return null;
  const out: Zone[] = [];
  for (const raw of input.slice(0, 20)) {
    const z = raw as Partial<Zone>;
    if (!z || typeof z.name !== "string" || !Array.isArray(z.points)) return null;
    const points = z.points
      .filter((pt): pt is LatLng => Array.isArray(pt) && pt.length === 2 && pt.every((n) => typeof n === "number" && Number.isFinite(n)))
      .map(([a, b]) => [Math.round(a * 1e6) / 1e6, Math.round(b * 1e6) / 1e6] as LatLng);
    if (points.length < 3) return null;
    out.push({
      id: typeof z.id === "string" && z.id ? z.id.slice(0, 40) : `zone-${out.length + 1}`,
      code: typeof z.code === "string" && z.code.trim() ? z.code.trim().slice(0, 30) : `Zone ${out.length + 1}`,
      name: z.name.trim().slice(0, 60) || `Zone ${out.length + 1}`,
      color: typeof z.color === "string" && /^#[0-9a-fA-F]{6}$/.test(z.color) ? z.color : ZONE_COLORS[out.length % ZONE_COLORS.length],
      day: typeof z.day === "number" && z.day >= 0 && z.day <= 6 ? z.day : null,
      description: typeof z.description === "string" ? z.description.slice(0, 200) : "",
      homeEstimate: typeof z.homeEstimate === "number" && z.homeEstimate >= 0 ? Math.round(z.homeEstimate) : undefined,
      points,
    });
  }
  return out;
}

export function zoneLabel(z: Pick<Zone, "code" | "name">) {
  return z.code && z.code !== z.name ? `${z.code}: ${z.name}` : z.name;
}
