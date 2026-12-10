import type { Settings } from "./config";
import { addDays, formatISO, weekday } from "./pricing";
import type { Booking } from "./types";
import type { LatLng, Zone } from "./zones";

/*
 * Weekly route planner (see reference/ASRAN-booking-and-routing-rules.md).
 *
 * Customers book a WEEK. Each week:
 *   1. Days the owner has confirmed keep exactly the homes that were confirmed (they're locked and emailed).
 *   2. Every other PAID home booked that week is grouped into clusters of the closest homes. Each cluster
 *      fills one weekday up to 20 homes (hours are shown but don't limit a day).
 *   3. Clusters go onto the open weekdays in order. If the weekdays can't hold everyone (late payments),
 *      the rest go onto Saturday, then Sunday (overflow days). Anything still left is "unplaced".
 *   4. Each day's stops run from the farthest home back toward home base.
 * Unpaid bookings are never routed. When checking whether a week still has room for a new booking,
 * unpaid holds are counted as if paid, so a hold really holds a spot. Weekends are never sold.
 */

const ROAD_FACTOR = 1.35; // roads are longer than a straight line
const DRIVE_KMH = 55;
export const OVERFLOW_WEEKDAYS = [6, 0]; // Saturday, Sunday

export type Stop = {
  key: string; // `${code}:${week}`
  code: string;
  /** The week this cut was booked for (Monday). */
  usualDate: string;
  zoneId: string;
  lat: number;
  lng: number;
  name: string;
  homeownerName: string;
  houseNumber: string;
  phone: string;
  email: string;
  dogs: boolean;
  access: string;
  directions: string;
  addons: { trim: boolean; blow: boolean };
  paid: boolean;
  /** Not in its booked week any more (slid here by a rain day). */
  moved: boolean;
  /** Spots this home takes on a day: 1 for a standard yard, 1.5 for a large yard. */
  weight: number;
  large: boolean;
  status: "scheduled" | "done" | "missed" | "skipped";
};

export type DayPlan = {
  date: string;
  /** Weekday = normal work day. Overflow = Saturday/Sunday (late payments, rain). */
  kind: "weekday" | "overflow";
  locked: boolean;
  lockedAt: string | null;
  /** Day is in the past (or today) and wasn't confirmed: nothing new is planned onto it. */
  closed: boolean;
  /** Rained out (owner pressed Rain day). */
  rain: boolean;
  stops: Stop[];
  homes: number;
  /** Spots used out of the day's 20 (a large yard is 1.5). */
  spots: number;
  cutMinutes: number;
  driveMinutes: number;
  totalMinutes: number;
  km: number;
  /** No room for another home (its spots are used up). */
  full: boolean;
  over: boolean;
  /** Longer than the "long day" warning in Settings (information only). */
  long: boolean;
};

export type WeekPlan = { week: string; days: DayPlan[]; unplaced: Stop[] };

export type DayLock = {
  date: string;
  /** When the owner confirmed this day. */
  lockedAt: string;
  keys: string[];
  emailedAt?: string | null;
  morningAt?: string | null;
  /** Set when a rain day slid this route here from another date. */
  movedFrom?: string | null;
  /** This day was rained out: nothing is planned on it. */
  rain?: boolean;
};

export type PlanContext = {
  settings: Settings;
  bookings: Booking[];
  locks: Record<string, DayLock>;
};

export type PlanOptions = {
  /** Count unpaid holds too (used to decide whether a week still has room to sell). */
  includePending?: boolean;
  /** Extra stops to test ("would this booking fit?"). */
  extra?: Stop[];
  /** Use Saturday/Sunday for homes that don't fit on weekdays. Off when deciding what we can sell. */
  allowOverflow?: boolean;
  today: string;
};

/* ---------------- geometry ---------------- */

export function metres(a: LatLng, b: LatLng) {
  const kx = 111320 * Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * 110540, (a[1] - b[1]) * kx);
}

export function zoneCentre(z: Zone): LatLng {
  const n = z.points.length;
  return [z.points.reduce((s, p) => s + p[0], 0) / n, z.points.reduce((s, p) => s + p[1], 0) / n];
}

/* ---------------- time ---------------- */

/** Monday of the week a date falls in. */
export function weekStart(date: string) {
  const d = weekday(date);
  return addDays(date, d === 0 ? -6 : 1 - d);
}

/** Work days (Mon-Fri) of a week inside the season. */
export function weekDates(ws: string, settings: Settings) {
  const out: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    if (!settings.operatingDays.includes(weekday(d))) continue;
    if (settings.blackoutDates.includes(d)) continue;
    if (d < settings.calendarStart || d > settings.calendarEnd) continue;
    out.push(d);
  }
  return out;
}

/** Saturday and Sunday of a week (overflow only). */
export function overflowDates(ws: string, settings: Settings) {
  return [addDays(ws, 5), addDays(ws, 6)].filter((d) => OVERFLOW_WEEKDAYS.includes(weekday(d)) && !settings.operatingDays.includes(weekday(d)) && d >= settings.calendarStart);
}

/** Week 1 = the pre-booking week (the week the season starts). */
export function firstWeek(settings: Settings) {
  return weekStart(settings.calendarStart);
}

/** Every week of the season (Mondays). */
export function seasonWeeks(settings: Settings) {
  const out: string[] = [];
  for (let ws = firstWeek(settings); ws <= settings.calendarEnd; ws = addDays(ws, 7)) if (weekDates(ws, settings).length) out.push(ws);
  return out;
}

/** Shorten a path between two fixed ends by undoing crossings (2-opt). */
function twoOpt(list: Stop[], start: LatLng, end: LatLng) {
  const pts = list.map((s) => [s.lat, s.lng] as LatLng);
  const at = (i: number): LatLng => (i < 0 ? start : i >= pts.length ? end : pts[i]);
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 50) {
    improved = false;
    for (let i = 0; i < pts.length - 1; i++)
      for (let k = i + 1; k < pts.length; k++) {
        const before = metres(at(i - 1), at(i)) + metres(at(k), at(k + 1));
        const after = metres(at(i - 1), at(k)) + metres(at(i), at(k + 1));
        if (after + 1 < before) {
          pts.splice(i, k - i + 1, ...pts.slice(i, k + 1).reverse());
          list.splice(i, k - i + 1, ...list.slice(i, k + 1).reverse());
          improved = true;
        }
      }
  }
  return list;
}

/** Order a day's stops: start at the farthest home, then nearest-next, working back toward home base. */
export function routeDay(stops: Stop[], base: LatLng, settings: Settings) {
  let ordered: Stop[] = [];
  if (stops.length) {
    const left = [...stops];
    const farIdx = left.reduce((bi, s, i) => (metres(base, [s.lat, s.lng]) > metres(base, [left[bi].lat, left[bi].lng]) ? i : bi), 0);
    let at: Stop = left.splice(farIdx, 1)[0];
    ordered.push(at);
    while (left.length) {
      let idx = 0;
      let near = Infinity;
      left.forEach((s, i) => {
        const m = metres([at.lat, at.lng], [s.lat, s.lng]);
        if (m < near) (near = m), (idx = i);
      });
      at = left.splice(idx, 1)[0];
      ordered.push(at);
    }
    if (ordered.length > 2) ordered = twoOpt(ordered, base, base);
  }
  let m = 0;
  let prev: LatLng = base;
  for (const s of ordered) {
    m += metres(prev, [s.lat, s.lng]);
    prev = [s.lat, s.lng];
  }
  if (ordered.length) m += metres(prev, base);
  const km = (m * ROAD_FACTOR) / 1000;
  const driveMinutes = Math.round((km / DRIVE_KMH) * 60);
  const cutMinutes = ordered.length * settings.minutesPerHome;
  return { ordered, km: Math.round(km * 10) / 10, driveMinutes, cutMinutes, totalMinutes: cutMinutes + driveMinutes };
}

/* ---------------- stops ---------------- */

export const LARGE_YARD_SPOTS = 1.5;
const largeYard = (b: Booking) => b.yard === "large";
/** Spots a list of homes takes on a day. */
export const spotsOf = (list: Stop[]) => list.reduce((n, s) => n + (s.weight ?? 1), 0);

export function stopsFromBookings(ctx: PlanContext, includePending = false): Stop[] {
  const zones = new Map(ctx.settings.zones.map((z) => [z.id, z]));
  const out: Stop[] = [];
  for (const b of ctx.bookings) {
    const routed = b.status === "confirmed" || (includePending && b.status === "pending");
    if (!routed) continue;
    const z = zones.get(b.zoneId);
    const fallback = z ? zoneCentre(z) : ([53.7, -109.95] as LatLng);
    for (const c of b.cuts) {
      if (c.status === "skipped") continue;
      out.push({
        key: `${b.code}:${c.date}`,
        code: b.code,
        usualDate: weekStart(c.date),
        zoneId: b.zoneId,
        lat: b.lat ?? fallback[0],
        lng: b.lng ?? fallback[1],
        name: b.businessName || b.name,
        homeownerName: b.homeownerName || b.name,
        houseNumber: b.houseNumberDisplay,
        phone: b.phone,
        email: b.email,
        dogs: !!b.dogs,
        access: b.access ?? "",
        directions: b.directions,
        addons: b.addons,
        paid: b.status === "confirmed",
        moved: false,
        weight: largeYard(b) ? LARGE_YARD_SPOTS : 1,
        large: largeYard(b),
        status: c.status ?? "scheduled",
      });
    }
  }
  return out;
}

/* ---------------- clustering ---------------- */

/**
 * Group stops into days of the closest homes. Start each day at the farthest home not yet placed and keep adding
 * the home nearest to that group until the day is full (homes or hours).
 */
export function clusterStops(stops: Stop[], settings: Settings, maxClusters: number): { clusters: Stop[][]; left: Stop[] } {
  const base = settings.homeBase;
  const remaining = [...stops].sort((a, b) => a.key.localeCompare(b.key));
  const clusters: Stop[][] = [];
  // Days are limited by spots (20; a large yard takes 1.5). Hours are shown for planning but don't cap a day.
  const fits = (list: Stop[]) => spotsOf(list) <= settings.dailyCapacity;
  while (remaining.length && clusters.length < maxClusters) {
    let seedIdx = 0;
    remaining.forEach((s, i) => {
      if (metres(base, [s.lat, s.lng]) > metres(base, [remaining[seedIdx].lat, remaining[seedIdx].lng])) seedIdx = i;
    });
    const cluster = [remaining.splice(seedIdx, 1)[0]];
    for (;;) {
      if (!remaining.length || spotsOf(cluster) + 1 > settings.dailyCapacity) break;
      const ranked = remaining
        .map((s) => ({ s, d: Math.min(...cluster.map((c) => metres([c.lat, c.lng], [s.lat, s.lng]))) }))
        .sort((a, b) => a.d - b.d || a.s.key.localeCompare(b.s.key));
      let added = false;
      for (const { s } of ranked.slice(0, 4)) {
        if (fits([...cluster, s])) {
          cluster.push(s);
          remaining.splice(remaining.indexOf(s), 1);
          added = true;
          break;
        }
      }
      if (!added) break;
    }
    clusters.push(cluster);
  }
  return { clusters, left: remaining };
}

/* ---------------- planning ---------------- */

function dayPlan(date: string, kind: DayPlan["kind"], stops: Stop[], ctx: PlanContext, closed: boolean): DayPlan {
  const { settings } = ctx;
  const r = routeDay(stops, settings.homeBase, settings);
  const lock = ctx.locks[date];
  return {
    date,
    kind,
    locked: !!lock && !lock.rain,
    lockedAt: lock?.lockedAt ?? null,
    closed: closed || !!lock?.rain,
    rain: !!lock?.rain,
    stops: r.ordered,
    homes: r.ordered.length,
    spots: spotsOf(r.ordered),
    cutMinutes: r.cutMinutes,
    driveMinutes: r.driveMinutes,
    totalMinutes: r.totalMinutes,
    km: r.km,
    full: spotsOf(r.ordered) + 1 > settings.dailyCapacity,
    over: spotsOf(r.ordered) > settings.dailyCapacity,
    long: r.totalMinutes > settings.maxDayMinutes,
  };
}

/** Plan one week (Monday `ws`). */
export function planWeek(ws: string, ctx: PlanContext, opts: PlanOptions): WeekPlan {
  const { settings } = ctx;
  const work = weekDates(ws, settings);
  const extraDays = overflowDates(ws, settings);
  const all = [...stopsFromBookings(ctx, opts.includePending), ...(opts.extra ?? [])];
  const byKey = new Map(all.map((s) => [s.key, s]));
  const lockedKey = new Map<string, string>();
  for (const l of Object.values(ctx.locks)) for (const k of l.keys) lockedKey.set(k, l.date);

  const placed = new Map<string, Stop[]>();
  for (const d of [...work, ...extraDays]) {
    const lock = ctx.locks[d];
    placed.set(d, lock ? lock.keys.map((k) => byKey.get(k)).filter((s): s is Stop => !!s).map((s) => ({ ...s, moved: s.usualDate !== ws })) : []);
  }

  const free = all.filter((s) => s.usualDate === ws && !lockedKey.has(s.key) && s.status !== "done");
  const openWork = work.filter((d) => !ctx.locks[d] && d >= opts.today);
  const { clusters, left } = clusterStops(free, settings, openWork.length);
  clusters.forEach((c, i) => placed.set(openWork[i], c));

  let unplaced = left;
  if (opts.allowOverflow && unplaced.length) {
    const openExtra = extraDays.filter((d) => !ctx.locks[d] && d >= opts.today);
    const more = clusterStops(unplaced, settings, openExtra.length);
    more.clusters.forEach((c, i) => placed.set(openExtra[i], c));
    unplaced = more.left;
  }

  const days = [
    ...work.map((d) => dayPlan(d, "weekday", placed.get(d)!, ctx, !ctx.locks[d] && d < opts.today)),
    ...extraDays.filter((d) => placed.get(d)!.length || ctx.locks[d]).map((d) => dayPlan(d, "overflow", placed.get(d)!, ctx, !ctx.locks[d] && d < opts.today)),
  ];
  return { week: ws, days, unplaced };
}

/** A pretend stop for testing whether a new booking fits. */
export function testStop(key: string, week: string, zoneId: string, lat: number, lng: number, large = false): Stop {
  return {
    key,
    code: key,
    usualDate: week,
    zoneId,
    lat,
    lng,
    name: "",
    homeownerName: "",
    houseNumber: "",
    phone: "",
    email: "",
    dogs: false,
    access: "",
    directions: "",
    addons: { trim: false, blow: false },
    paid: false,
    moved: false,
    weight: large ? LARGE_YARD_SPOTS : 1,
    large,
    status: "scheduled",
  };
}

/** Does this week still have room on its open weekdays for one more home at this spot? (Unpaid holds count.) */
export function weekHasRoom(ctx: PlanContext, week: string, zoneId: string, lat: number, lng: number, today: string, large = false) {
  const before = planWeek(week, ctx, { includePending: true, today });
  const after = planWeek(week, ctx, { includePending: true, today, extra: [testStop("NEW", week, zoneId, lat, lng, large)] });
  return after.unplaced.length <= before.unplaced.length && !after.unplaced.some((s) => s.key === "NEW");
}

/** Rough number of homes a week can still take on its open weekdays (shown on the booking page). Unpaid holds count. */
export function weekSpots(ctx: PlanContext, week: string, today: string) {
  const { settings } = ctx;
  const plan = planWeek(week, ctx, { includePending: true, today });
  if (plan.unplaced.length) return 0;
  let n = 0;
  for (const d of plan.days) {
    if (d.kind !== "weekday" || d.locked || d.closed) continue;
    n += Math.max(0, Math.floor(settings.dailyCapacity - d.spots));
  }
  return n;
}

export function fmtHours(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export { formatISO };
