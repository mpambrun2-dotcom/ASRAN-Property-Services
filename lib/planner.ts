import type { Settings } from "./config";
import { addDays, formatISO, parseDate, todayInSask, weekday } from "./pricing";
import type { Booking } from "./types";
import type { LatLng, Zone } from "./zones";

/*
 * Weekly planner.
 * Customers book a week (their zone's usual day). Each week we:
 *   1. put every booked cut on its zone's usual day,
 *   2. if a day is over the limit (homes or hours), move homes from a zone on that day to a lighter day
 *      whose zones border it - earlier in the week first - and put them first on that day's route,
 *   3. order each day's stops from the farthest out back toward home base (Sesame Street),
 *   4. estimate hours: cutting time + driving.
 * At 6 AM the day before, a day's plan is locked and the customers are emailed at 6 PM.
 */

export const PLAN_ACTIVE: Booking["status"][] = ["pending", "confirmed"];
export const NEIGHBOUR_METRES = 1000;
const ROAD_FACTOR = 1.35; // roads are longer than a straight line
const DRIVE_KMH = 55;

export type Stop = {
  key: string; // `${code}:${usualDate}`
  code: string;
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
  /** Moved here from its zone's usual day to balance the week. */
  moved: boolean;
  /** When the booking was made (late bookings, made after their usual day locked, go on the best open day). */
  bookedAt: string;
  status: "scheduled" | "done" | "missed" | "skipped";
};

export type DayPlan = {
  date: string;
  /** Saturday or Sunday: overflow only, never booked directly. */
  overflow: boolean;
  confirmed: boolean;
  rain: boolean;
  /** Paid homes on the day. */
  paidHomes: number;
  /** Full with paid homes and waiting for Ray to confirm. */
  readyToConfirm: boolean;
  locked: boolean;
  lockedAt: string | null;
  stops: Stop[];
  homes: number;
  cutMinutes: number;
  driveMinutes: number;
  totalMinutes: number;
  km: number;
  over: boolean;
};

/**
 * A day record. keys = homes pinned to this day (told their day, or moved here by a rain day).
 * confirmed = Ray confirmed the day: it's locked and takes no more homes.
 * rain = Ray called a rain day: nobody is cut, homes slid to the next day.
 */
export type DayLock = {
  date: string;
  lockedAt: string;
  keys: string[];
  confirmed?: boolean;
  rain?: boolean;
  fullNotifiedAt?: string | null;
  emailedAt?: string | null;
  morningAt?: string | null;
};

export type PlanContext = {
  settings: Settings;
  bookings: Booking[];
  locks: Record<string, DayLock>;
  now?: Date;
};

/* ---------------- geometry ---------------- */

export function metres(a: LatLng, b: LatLng) {
  const kx = 111320 * Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * 110540, (a[1] - b[1]) * kx);
}

function segDist(p: LatLng, a: LatLng, b: LatLng) {
  const kx = 111320 * Math.cos((p[0] * Math.PI) / 180);
  const P = [p[1] * kx, p[0] * 110540];
  const A = [a[1] * kx, a[0] * 110540];
  const B = [b[1] * kx, b[0] * 110540];
  const dx = B[0] - A[0];
  const dy = B[1] - A[1];
  const t = dx || dy ? Math.max(0, Math.min(1, ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(P[0] - (A[0] + t * dx), P[1] - (A[1] + t * dy));
}

function polyDist(a: LatLng[], b: LatLng[]) {
  let best = Infinity;
  for (const p of a) for (let i = 0; i < b.length; i++) best = Math.min(best, segDist(p, b[i], b[(i + 1) % b.length]));
  for (const p of b) for (let i = 0; i < a.length; i++) best = Math.min(best, segDist(p, a[i], a[(i + 1) % a.length]));
  return best;
}

const adjCache = new Map<string, Map<string, Set<string>>>();
/** Zones that touch or nearly touch each other (within 1 km). */
export function zoneNeighbours(zones: Zone[]): Map<string, Set<string>> {
  const sig = zones.map((z) => `${z.id}:${z.points.flat().join(",")}`).join("|");
  const hit = adjCache.get(sig);
  if (hit) return hit;
  const out = new Map<string, Set<string>>();
  for (const z of zones) out.set(z.id, new Set([z.id]));
  for (let i = 0; i < zones.length; i++)
    for (let j = i + 1; j < zones.length; j++)
      if (polyDist(zones[i].points, zones[j].points) <= NEIGHBOUR_METRES) {
        out.get(zones[i].id)!.add(zones[j].id);
        out.get(zones[j].id)!.add(zones[i].id);
      }
  if (adjCache.size > 20) adjCache.clear();
  adjCache.set(sig, out);
  return out;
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

/** When a day's plan locks: 6:00 AM Saskatchewan time the day before. */
export function lockInstant(date: string, settings: Settings) {
  return new Date(`${addDays(date, -1)}T${settings.lockTime}:00-06:00`);
}

export function isLockDue(date: string, settings: Settings, now = new Date()) {
  return now.getTime() >= lockInstant(date, settings).getTime();
}

/** Shorten a path between two fixed ends by undoing crossings (2-opt). */
function twoOpt(list: Stop[], start: LatLng, end: LatLng | null) {
  const pts = list.map((s) => [s.lat, s.lng] as LatLng);
  const at = (i: number): LatLng => (i < 0 ? start : i >= pts.length ? end ?? pts[pts.length - 1] : pts[i]);
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 50) {
    improved = false;
    for (let i = 0; i < pts.length - 1; i++)
      for (let k = i + 1; k < pts.length; k++) {
        const before = metres(at(i - 1), at(i)) + (end || k < pts.length - 1 ? metres(at(k), at(k + 1)) : 0);
        const after = metres(at(i - 1), at(k)) + (end || k < pts.length - 1 ? metres(at(i), at(k + 1)) : 0);
        if (after + 1 < before) {
          pts.splice(i, k - i + 1, ...pts.slice(i, k + 1).reverse());
          list.splice(i, k - i + 1, ...list.slice(i, k + 1).reverse());
          improved = true;
        }
      }
  }
  return list;
}

/**
 * Order a day's stops. Homes moved in from another day go first, picked up on the way out from home base.
 * Then the day's own homes: farthest out first, working back toward home.
 */
export function routeDay(stops: Stop[], base: LatLng, settings: Settings) {
  const nn = (group: Stop[], from: LatLng) => {
    const left = [...group];
    const out: Stop[] = [];
    let at = from;
    while (left.length) {
      let idx = 0;
      let near = Infinity;
      left.forEach((s, i) => {
        const m = metres(at, [s.lat, s.lng]);
        if (m < near) (near = m), (idx = i);
      });
      const [s] = left.splice(idx, 1);
      out.push(s);
      at = [s.lat, s.lng];
    }
    return out;
  };
  const own = stops.filter((s) => !s.moved);
  const movedIn = stops.filter((s) => s.moved);
  // own homes: start at the farthest, then nearest-next (ends close to home)
  let ownOrder: Stop[] = [];
  if (own.length) {
    const far = own.reduce((a, b) => (metres(base, [b.lat, b.lng]) > metres(base, [a.lat, a.lng]) ? b : a));
    ownOrder = [far, ...nn(own.filter((s) => s !== far), [far.lat, far.lng])];
  }
  const ownStart: LatLng = ownOrder.length ? [ownOrder[0].lat, ownOrder[0].lng] : base;
  // moved homes: on the way out, from home toward where the day's own route starts
  let movedOrder = nn(movedIn, base);
  movedOrder = twoOpt(movedOrder, base, ownStart);
  const movedEnd: LatLng = movedOrder.length ? [movedOrder[movedOrder.length - 1].lat, movedOrder[movedOrder.length - 1].lng] : base;
  if (ownOrder.length > 2) ownOrder = twoOpt(ownOrder, movedEnd, base);
  const ordered = [...movedOrder, ...ownOrder];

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

/* ---------------- planning ---------------- */

/** The usual day for a zone in a given week (Monday + zone day); Monday if the zone has no day. */
export function usualDayIn(monday: string, zone: Zone | undefined) {
  const d = zone?.day;
  return d && d >= 1 && d <= 5 ? addDays(monday, d - 1) : monday;
}

export function stopsFromBookings(ctx: PlanContext): Stop[] {
  const zones = new Map(ctx.settings.zones.map((z) => [z.id, z]));
  const out: Stop[] = [];
  for (const b of ctx.bookings) {
    if (!PLAN_ACTIVE.includes(b.status)) continue;
    const z = zones.get(b.zoneId);
    const fallback = z ? zoneCentre(z) : ([53.7, -109.95] as LatLng);
    for (const c of b.cuts) {
      if (!c.date || c.status === "skipped") continue;
      const week = weekStart(c.date);
      out.push({
        key: `${b.code}:${week}`,
        code: b.code,
        usualDate: usualDayIn(week, z),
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
        bookedAt: b.createdAt,
        status: c.status ?? "scheduled",
      });
    }
  }
  return out;
}

/** Mon-Fri work days plus Saturday and Sunday as overflow days. */
export function weekDates(ws: string, settings: Settings) {
  const out: { date: string; overflow: boolean }[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    if (settings.blackoutDates.includes(d)) continue;
    const wd = weekday(d);
    if (settings.operatingDays.includes(wd)) {
      if (d < settings.calendarStart || d > settings.calendarEnd) continue;
      out.push({ date: d, overflow: false });
    } else if (wd === 0 || wd === 6) {
      if (d < settings.calendarStart) continue;
      out.push({ date: d, overflow: true });
    }
  }
  return out;
}

/** Plan one week. `extra` lets the booking system test "would this still fit?". */
export function planWeek(ws: string, ctx: PlanContext, extra: Stop[] = []): DayPlan[] {
  const { settings } = ctx;
  const base = settings.homeBase;
  const now = ctx.now ?? new Date();
  const today = todayInSask(now);
  const dayList = weekDates(ws, settings);
  const dates = dayList.map((d) => d.date);
  const isOverflow = new Set(dayList.filter((d) => d.overflow).map((d) => d.date));
  const allStops = [...stopsFromBookings(ctx), ...extra];
  const byKey = new Map(allStops.map((s) => [s.key, s]));
  // where each pinned home is pinned (a rain day can pin a home into the next week)
  const pinnedAt = new Map<string, string>();
  for (const rec of Object.values(ctx.locks)) for (const k of rec.keys) pinnedAt.set(k, rec.date);
  const neighbours = zoneNeighbours(settings.zones);
  const zoneDay = new Map(settings.zones.map((z) => [z.id, z.day]));

  const days = new Map<string, Stop[]>(dates.map((d) => [d, []]));
  const rec = (d: string) => ctx.locks[d];
  // Closed = Ray confirmed it, it's a rain day, or it's already gone by. Today stays open for same-day additions.
  const closed = (d: string) => !!rec(d)?.confirmed || !!rec(d)?.rain || d < today;

  // 1. Pinned homes go on their pinned day.
  const placed = new Set<string>();
  for (const d of dates) {
    for (const k of rec(d)?.keys ?? []) {
      const s = byKey.get(k);
      if (s && !placed.has(k)) {
        days.get(d)!.push({ ...s, moved: s.usualDate !== d });
        placed.add(k);
      }
    }
  }
  // 2. Everyone else in this week starts on their zone's usual day, if it's open.
  const distanceTo = (s: Stop, d: string) => {
    const p: LatLng = [s.lat, s.lng];
    const on = days.get(d)!;
    if (on.length) return Math.min(...on.map((x) => metres(p, [x.lat, x.lng])));
    const usual = settings.zones.filter((z) => z.day === weekday(d));
    if (usual.length) return Math.min(...usual.map((z) => metres(p, zoneCentre(z))));
    return metres(p, base);
  };
  const late: Stop[] = [];
  for (const s of allStops) {
    if (placed.has(s.key)) continue;
    if (weekStart(s.usualDate) !== ws) continue;
    const pin = pinnedAt.get(s.key);
    if (pin && !dates.includes(pin)) continue; // pinned into another week
    if (days.has(s.usualDate) && !closed(s.usualDate)) days.get(s.usualDate)!.push({ ...s, moved: false });
    else late.push(s);
  }
  // 3. Homes whose usual day is closed go on the open work day where they add the least driving.
  for (const s of late) {
    const open = dates.filter((x) => !closed(x) && !isOverflow.has(x));
    const pool = open.length ? open : dates.filter((x) => !closed(x));
    if (!pool.length) continue;
    let best = pool[0];
    let bestM = Infinity;
    for (const x of pool) {
      const m = distanceTo(s, x);
      if (m < bestM - 1) (bestM = m), (best = x);
    }
    days.get(best)!.push({ ...s, moved: best !== s.usualDate });
  }

  const minutes = (list: Stop[]) => routeDay(list, base, settings).totalMinutes;
  const over = (list: Stop[]) => list.length > settings.dailyCapacity || minutes(list) > settings.maxDayMinutes;
  const zonesOn = (d: string) => {
    const set = new Set(days.get(d)!.map((s) => s.zoneId));
    for (const [zid, day] of zoneDay) if (day === weekday(d)) set.add(zid);
    return set;
  };

  // 4. Balance: move homes (never pinned ones) off over-full days onto a nearby lighter day.
  //    Work days first, earlier first; Saturday/Sunday only as overflow.
  for (let guard = 0; guard < 400; guard++) {
    const overDay = dates.find((d) => !closed(d) && over(days.get(d)!));
    if (!overDay) break;
    const from = days.get(overDay)!;
    const pinnedHere = new Set(rec(overDay)?.keys ?? []);
    const dist = (a: string) => Math.abs(parseDate(a).getTime() - parseDate(overDay).getTime());
    const targets = dates
      .filter((d) => d !== overDay && !closed(d))
      .sort((a, b) => Number(isOverflow.has(a)) - Number(isOverflow.has(b)) || Number(a > overDay) - Number(b > overDay) || dist(a) - dist(b));
    let movedOne = false;
    for (const t of targets) {
      const to = days.get(t)!;
      const near = zonesOn(t);
      const counts = new Map<string, number>();
      for (const s of from) counts.set(s.zoneId, (counts.get(s.zoneId) ?? 0) + 1);
      const movable = from.filter((s) => !pinnedHere.has(s.key));
      const bordering = movable.filter((s) => [...(neighbours.get(s.zoneId) ?? [])].some((z) => near.has(z)));
      // Prefer homes from zones bordering the target day; if none fit, any home can move (nearest to that day's homes first).
      const pool = bordering.some((x) => !over([...to, x])) ? bordering : movable;
      const cands = [...pool].sort(
        (a, b) =>
          (pool === movable ? distanceTo(a, t) - distanceTo(b, t) : 0) ||
          (a.moved === b.moved ? 0 : a.moved ? -1 : 1) ||
          counts.get(a.zoneId)! - counts.get(b.zoneId)! ||
          a.key.localeCompare(b.key),
      );
      for (const s of cands) {
        const trial = [...to, { ...s, moved: t !== s.usualDate }];
        if (over(trial)) continue;
        from.splice(from.indexOf(s), 1);
        to.push({ ...s, moved: t !== s.usualDate });
        movedOne = true;
        break;
      }
      if (movedOne) break;
    }
    if (!movedOne) break; // can't fix this day - it stays flagged as over
  }

  return dates.map((d) => {
    const r = routeDay(days.get(d)!, base, settings);
    const lock = rec(d);
    const paidHomes = r.ordered.filter((s) => s.paid).length;
    const confirmed = !!lock?.confirmed;
    return {
      date: d,
      overflow: isOverflow.has(d),
      confirmed,
      rain: !!lock?.rain,
      paidHomes,
      // Full = can't take one more home (20 homes, or the hours limit), and every home on it has paid.
      readyToConfirm:
        !confirmed && !lock?.rain && !isOverflow.has(d) && d >= today && paidHomes === r.ordered.length && paidHomes > 0 &&
        (paidHomes >= settings.dailyCapacity || r.totalMinutes + settings.minutesPerHome + 3 > settings.maxDayMinutes),
      locked: confirmed,
      lockedAt: lock?.lockedAt ?? null,
      stops: r.ordered,
      homes: r.ordered.length,
      cutMinutes: r.cutMinutes,
      driveMinutes: r.driveMinutes,
      totalMinutes: r.totalMinutes,
      km: r.km,
      over: r.ordered.length > settings.dailyCapacity || r.totalMinutes > settings.maxDayMinutes,
    };
  });
}

function blankStop(key: string, week: string, zone: Zone, lat: number, lng: number, now: Date): Stop {
  return {
    key,
    code: "NEW",
    usualDate: usualDayIn(week, zone),
    zoneId: zone.id,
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
    bookedAt: now.toISOString(),
    status: "scheduled",
  };
}

/** Would a new home in each of these weeks still fit on a work day without any day going over? Returns the weeks that don't. */
export function weeksThatDontFit(ctx: PlanContext, zone: Zone, lat: number | null, lng: number | null, weeks: string[]): string[] {
  const centre = zoneCentre(zone);
  const now = ctx.now ?? new Date();
  const bad: string[] = [];
  for (const w of [...new Set(weeks)]) {
    const before = planWeek(w, ctx).filter((p) => p.over).length;
    const after = planWeek(w, ctx, [blankStop(`NEW:${w}`, w, zone, lat ?? centre[0], lng ?? centre[1], now)]);
    const landed = after.find((p) => p.stops.some((s) => s.key === `NEW:${w}`));
    if (!landed || landed.overflow || after.filter((p) => p.over).length > before) bad.push(w);
  }
  return bad;
}

/** Room left in each week for the booking page: weekly cap, and spare room on open work days. */
export function weekSpots(ctx: PlanContext, weeks: string[]): Record<string, number> {
  const { settings } = ctx;
  const out: Record<string, number> = {};
  const load: Record<string, number> = {};
  for (const s of stopsFromBookings(ctx)) load[weekStart(s.usualDate)] = (load[weekStart(s.usualDate)] ?? 0) + 1;
  for (const w of weeks) {
    const plan = planWeek(w, ctx);
    const spare = plan
      .filter((p) => !p.overflow && !p.confirmed && !p.rain && p.date >= todayInSask(ctx.now ?? new Date()))
      .reduce((n, p) => n + Math.max(0, Math.min(settings.dailyCapacity - p.homes, Math.floor((settings.maxDayMinutes - p.totalMinutes) / (settings.minutesPerHome + 4)))), 0);
    out[w] = Math.max(0, Math.min(settings.weeklyCap - (load[w] ?? 0), spare));
  }
  return out;
}

export function fmtHours(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export { formatISO };
