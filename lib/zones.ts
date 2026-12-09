// Service zones around Onion Lake Cree Nation (Alberta / Saskatchewan border).
// These are DRAFT shapes placed from public reference points. Ray reshapes them in /admin -> Zones,
// and the saved version (stored with the season settings) replaces these defaults.

export type LatLng = [number, number];

export type Zone = {
  id: string;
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
export const MAP_CENTER: LatLng = [53.693, -109.94];
export const HAMLET: LatLng = [53.7175, -110.0019];

export const ZONE_COLORS = ["#d4a63a", "#5fa24a", "#2f8f9d", "#4a7fc1", "#9a5aa8", "#c8643c", "#7a8f2e", "#b84f7d"];

export const DEFAULT_ZONES: Zone[] = [
  {
    id: "village",
    name: "Village and hamlet",
    color: "#d4a63a",
    day: 1,
    description: "The hamlet at Highway 17 and 797, and homes east along the main road.",
    homeEstimate: 165,
    points: [
      [53.7225, -110.012],
      [53.7225, -109.95],
      [53.706, -109.95],
      [53.706, -110.012],
    ],
  },
  {
    id: "north",
    name: "North subdivisions",
    color: "#5fa24a",
    day: 2,
    description: "The housing subdivisions and homes north of the village.",
    homeEstimate: 187,
    points: [
      [53.766, -110.005],
      [53.766, -109.93],
      [53.7225, -109.93],
      [53.7225, -110.005],
    ],
  },
  {
    id: "hwy17",
    name: "Highway 17 south",
    color: "#9a5aa8",
    day: 3,
    description: "Homes along Highway 17 south of the village, on the Saskatchewan side.",
    homeEstimate: 37,
    points: [
      [53.706, -110.012],
      [53.706, -109.975],
      [53.655, -109.975],
      [53.655, -110.012],
    ],
  },
  {
    id: "central",
    name: "Central Highway 797",
    color: "#2f8f9d",
    day: 3,
    description: "Homes along Highway 797 and the roads between the village and the community grounds.",
    homeEstimate: 113,
    points: [
      [53.706, -109.975],
      [53.706, -109.9],
      [53.655, -109.9],
      [53.655, -109.975],
    ],
  },
  {
    id: "east",
    name: "Community grounds and east",
    color: "#c8643c",
    day: 4,
    description: "Homes around the community grounds and out to the east.",
    homeEstimate: 154,
    points: [
      [53.725, -109.9],
      [53.725, -109.84],
      [53.655, -109.84],
      [53.655, -109.9],
    ],
  },
  {
    id: "southtown",
    name: "South townsite",
    color: "#b84f7d",
    day: 5,
    description: "The townsite at the south end of the Nation.",
    homeEstimate: 100,
    points: [
      [53.655, -109.985],
      [53.655, -109.925],
      [53.624, -109.925],
      [53.624, -109.985],
    ],
  },
  {
    id: "southeast",
    name: "Southeast end",
    color: "#7a8f2e",
    day: 5,
    description: "Rural homes in the southeast corner.",
    homeEstimate: 79,
    points: [
      [53.7, -109.84],
      [53.7, -109.8],
      [53.62, -109.8],
      [53.62, -109.925],
      [53.655, -109.925],
      [53.655, -109.84],
    ],
  },
  {
    id: "alberta",
    name: "Alberta side",
    color: "#4a7fc1",
    day: 3,
    description: "Homes west of Highway 17, on the Alberta side of the border.",
    homeEstimate: 43,
    points: [
      [53.718, -110.075],
      [53.718, -110.012],
      [53.636, -110.012],
      [53.636, -110.075],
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
