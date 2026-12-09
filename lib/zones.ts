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
};

/** Onion Lake hamlet, Highway 17 at Highway 797 / 641 (public gazetteer point). */
export const MAP_CENTER: LatLng = [53.713, -109.972];
export const HAMLET: LatLng = [53.7175, -110.0019];

export const ZONE_COLORS = ["#d4a63a", "#5fa24a", "#2f8f9d", "#4a7fc1", "#9a5aa8", "#c8643c", "#7a8f2e", "#b84f7d"];

export const DEFAULT_ZONES: Zone[] = [
  {
    id: "village",
    name: "Village core",
    color: "#d4a63a",
    day: 1,
    description: "The hamlet at Highway 17 and 797, and east along the main road.",
    points: [
      [53.7225, -110.0105],
      [53.7225, -109.975],
      [53.7165, -109.952],
      [53.716, -109.936],
      [53.7055, -109.936],
      [53.7055, -109.962],
      [53.708, -109.99],
      [53.708, -110.0105],
    ],
  },
  {
    id: "north",
    name: "North subdivisions",
    color: "#5fa24a",
    day: 2,
    description: "The housing subdivisions and homes north of the village.",
    points: [
      [53.766, -110.0065],
      [53.766, -109.958],
      [53.75, -109.932],
      [53.7225, -109.932],
      [53.7225, -110.0065],
    ],
  },
  {
    id: "east",
    name: "East to the lake",
    color: "#2f8f9d",
    day: 3,
    description: "Homes east of the village out toward Onion Lake.",
    points: [
      [53.766, -109.958],
      [53.766, -109.86],
      [53.698, -109.86],
      [53.698, -109.925],
      [53.7055, -109.936],
      [53.716, -109.936],
      [53.7225, -109.932],
      [53.75, -109.932],
    ],
  },
  {
    id: "south",
    name: "South and Highway 797",
    color: "#9a5aa8",
    day: 4,
    description: "South along Highway 17 and the roads southeast of the village.",
    points: [
      [53.708, -110.0065],
      [53.708, -109.99],
      [53.7055, -109.962],
      [53.7055, -109.936],
      [53.698, -109.925],
      [53.698, -109.86],
      [53.66, -109.86],
      [53.66, -110.0065],
    ],
  },
  {
    id: "alberta",
    name: "Alberta side",
    color: "#4a7fc1",
    day: 5,
    description: "Homes west of Highway 17, on the Alberta side of the border.",
    points: [
      [53.755, -110.085],
      [53.755, -110.0065],
      [53.7225, -110.0065],
      [53.7225, -110.0105],
      [53.708, -110.0105],
      [53.708, -110.0065],
      [53.66, -110.0065],
      [53.66, -110.085],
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
      points,
    });
  }
  return out;
}
