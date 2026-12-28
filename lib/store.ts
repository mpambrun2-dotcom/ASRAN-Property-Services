import "server-only";
import { promises as fs } from "fs";
import path from "path";
import { DEFAULT_SETTINGS, type Settings } from "./config";
import type { Booking } from "./types";
import { seedHomes, type Home } from "./homes";
import type { DayLock } from "./planner";

/*
 * Storage layer.
 * Production: Upstash Redis (connect it from the Vercel dashboard -> Storage / Marketplace -> Upstash Redis).
 *   Vercel adds KV_REST_API_URL + KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN).
 * Local / preview without a database: a JSON file (data is temporary on Vercel - preview use only).
 */

const BOOKINGS_KEY = "asran:bookings";
const SETTINGS_KEY = "asran:settings";
const LOCK_KEY = "asran:lock";
const HOMES_KEY = "asran:homes";
const LOCKS_KEY = "asran:locks";

const redisUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const redisToken = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export function storageMode(): "redis" | "file" {
  return redisUrl && redisToken ? "redis" : "file";
}

async function redis<T = unknown>(command: (string | number)[]): Promise<T> {
  const res = await fetch(redisUrl!, {
    method: "POST",
    headers: { Authorization: `Bearer ${redisToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  const json = (await res.json()) as { result?: T; error?: string };
  if (!res.ok || json.error) throw new Error(`Database error: ${json.error ?? res.status}`);
  return json.result as T;
}

/* ---------------- file fallback ---------------- */

const dataDir = process.env.ASRAN_DATA_DIR || (process.env.VERCEL ? "/tmp/asran-data" : path.join(process.cwd(), ".data"));
const dataFile = path.join(dataDir, "store.json");
type FileShape = { bookings: Record<string, Booking>; settings: Partial<Settings> | null; homes?: Record<string, Home>; locks?: Record<string, DayLock> };

async function readFile(): Promise<FileShape> {
  try {
    return JSON.parse(await fs.readFile(dataFile, "utf8")) as FileShape;
  } catch {
    return { bookings: {}, settings: null };
  }
}

async function writeFile(data: FileShape) {
  await fs.mkdir(dataDir, { recursive: true });
  const tmp = `${dataFile}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2));
  await fs.rename(tmp, dataFile);
}

/* ---------------- public API ---------------- */

export async function getSettings(): Promise<Settings> {
  let stored: Partial<Settings> | null = null;
  if (storageMode() === "redis") {
    const raw = await redis<string | null>(["GET", SETTINGS_KEY]);
    stored = raw ? (JSON.parse(raw) as Partial<Settings>) : null;
  } else {
    stored = (await readFile()).settings;
  }
  return mergeSettings(stored);
}

export function mergeSettings(stored: Partial<Settings> | null): Settings {
  if (!stored) return structuredClone(DEFAULT_SETTINGS);
  // Settings saved under the old offer (100 homes, 2 cuts for $80) take the new offer's numbers once.
  const d = DEFAULT_SETTINGS;
  const newOffer = stored.offerVersion !== d.offerVersion;
  const prices = { ...d.prices, ...(stored.prices ?? {}) };
  return {
    ...d,
    ...stored,
    ...(newOffer ? { offerVersion: d.offerVersion, homeCap: d.homeCap, prebookWeeks: d.prebookWeeks } : {}),
    prices: newOffer
      ? { ...prices, prebookResidentialFirst: d.prices.prebookResidentialFirst, prebookLargeYard: d.prices.prebookLargeYard, regularResidential: d.prices.regularResidential, largeYardExtra: d.prices.largeYardExtra }
      : prices,
    zones: Array.isArray(stored.zones) && stored.zones.length ? stored.zones : structuredClone(DEFAULT_SETTINGS.zones),
  };
}

export async function saveSettings(settings: Settings): Promise<void> {
  if (storageMode() === "redis") {
    await redis(["SET", SETTINGS_KEY, JSON.stringify(settings)]);
  } else {
    const data = await readFile();
    data.settings = settings;
    await writeFile(data);
  }
}

export async function listBookings(): Promise<Booking[]> {
  if (storageMode() === "redis") {
    const flat = await redis<string[]>(["HGETALL", BOOKINGS_KEY]);
    const out: Booking[] = [];
    for (let i = 1; i < flat.length; i += 2) out.push(JSON.parse(flat[i]) as Booking);
    return out;
  }
  return Object.values((await readFile()).bookings);
}

export async function getBooking(code: string): Promise<Booking | null> {
  if (storageMode() === "redis") {
    const raw = await redis<string | null>(["HGET", BOOKINGS_KEY, code]);
    return raw ? (JSON.parse(raw) as Booking) : null;
  }
  return (await readFile()).bookings[code] ?? null;
}

export async function saveBooking(booking: Booking): Promise<void> {
  if (storageMode() === "redis") {
    await redis(["HSET", BOOKINGS_KEY, booking.code, JSON.stringify(booking)]);
  } else {
    const data = await readFile();
    data.bookings[booking.code] = booking;
    await writeFile(data);
  }
}

/** Serializes booking creation so two customers can't take the last spot at the same moment. */
export async function withLock<T>(fn: () => Promise<T>): Promise<T> {
  if (storageMode() !== "redis") return fileLock(fn);
  const token = crypto.randomUUID();
  for (let attempt = 0; attempt < 40; attempt++) {
    const ok = await redis<string | null>(["SET", LOCK_KEY, token, "NX", "PX", 8000]);
    if (ok === "OK") {
      try {
        return await fn();
      } finally {
        const current = await redis<string | null>(["GET", LOCK_KEY]);
        if (current === token) await redis(["DEL", LOCK_KEY]);
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("The booking system is busy. Please try again in a moment.");
}

let fileChain: Promise<unknown> = Promise.resolve();
function fileLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = fileChain.then(fn, fn);
  fileChain = run.catch(() => undefined);
  return run;
}

/* ---------------- housing map ---------------- */

/** Homes saved by the owner (edited or added). Untouched satellite homes come from the seed file. */
async function savedHomes(): Promise<Record<string, Home>> {
  if (storageMode() === "redis") {
    const flat = await redis<string[]>(["HGETALL", HOMES_KEY]);
    const out: Record<string, Home> = {};
    for (let i = 1; i < flat.length; i += 2) out[flat[i - 1]] = JSON.parse(flat[i]) as Home;
    return out;
  }
  return (await readFile()).homes ?? {};
}

export async function listHomes(): Promise<Home[]> {
  const saved = await savedHomes();
  const merged = seedHomes().map((h) => saved[h.id] ?? h);
  for (const h of Object.values(saved)) if (h.source === "added") merged.push(h);
  return merged;
}

export async function saveHome(home: Home): Promise<void> {
  if (storageMode() === "redis") {
    await redis(["HSET", HOMES_KEY, home.id, JSON.stringify(home)]);
  } else {
    const data = await readFile();
    data.homes = { ...(data.homes ?? {}), [home.id]: home };
    await writeFile(data);
  }
}

export async function deleteAddedHome(id: string): Promise<void> {
  if (storageMode() === "redis") {
    await redis(["HDEL", HOMES_KEY, id]);
  } else {
    const data = await readFile();
    if (data.homes) delete data.homes[id];
    await writeFile(data);
  }
}

/* ---------------- day locks ---------------- */

export async function getLocks(): Promise<Record<string, DayLock>> {
  if (storageMode() === "redis") {
    const flat = await redis<string[]>(["HGETALL", LOCKS_KEY]);
    const out: Record<string, DayLock> = {};
    for (let i = 1; i < flat.length; i += 2) out[flat[i - 1]] = JSON.parse(flat[i]) as DayLock;
    return out;
  }
  return (await readFile()).locks ?? {};
}

export async function saveLock(lock: DayLock): Promise<void> {
  if (storageMode() === "redis") {
    await redis(["HSET", LOCKS_KEY, lock.date, JSON.stringify(lock)]);
  } else {
    const data = await readFile();
    data.locks = { ...(data.locks ?? {}), [lock.date]: lock };
    await writeFile(data);
  }
}

export async function deleteLock(date: string): Promise<void> {
  if (storageMode() === "redis") {
    await redis(["HDEL", LOCKS_KEY, date]);
  } else {
    const data = await readFile();
    if (data.locks) delete data.locks[date];
    await writeFile(data);
  }
}

/* ---------------- owner alerts + phone notifications ---------------- */

const ALERTS_KEY = "asran:alerts";
const PUSH_KEY = "asran:push";

export type Alert = {
  id: string;
  at: string;
  /** full = a day is fully booked; due = a day with homes is coming up unconfirmed; overflow = homes don't fit the week; info = anything else */
  kind: "full" | "due" | "overflow" | "info";
  date: string | null;
  title: string;
  body: string;
  resolvedAt: string | null;
};

export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string }; at: string };

async function hashAll<T>(key: string, fileField: "alerts" | "push"): Promise<Record<string, T>> {
  if (storageMode() === "redis") {
    const flat = await redis<string[]>(["HGETALL", key]);
    const out: Record<string, T> = {};
    for (let i = 1; i < flat.length; i += 2) out[flat[i - 1]] = JSON.parse(flat[i]) as T;
    return out;
  }
  const data = (await readFile()) as FileShape & { alerts?: Record<string, T>; push?: Record<string, T> };
  return (data[fileField] as Record<string, T>) ?? {};
}

async function hashSet<T>(key: string, fileField: "alerts" | "push", id: string, value: T | null) {
  if (storageMode() === "redis") {
    if (value === null) await redis(["HDEL", key, id]);
    else await redis(["HSET", key, id, JSON.stringify(value)]);
    return;
  }
  const data = (await readFile()) as FileShape & { alerts?: Record<string, unknown>; push?: Record<string, unknown> };
  const map = { ...((data[fileField] as Record<string, unknown>) ?? {}) };
  if (value === null) delete map[id];
  else map[id] = value;
  (data as Record<string, unknown>)[fileField] = map;
  await writeFile(data);
}

export const listAlerts = () => hashAll<Alert>(ALERTS_KEY, "alerts");
export const saveAlert = (a: Alert) => hashSet(ALERTS_KEY, "alerts", a.id, a);
export const listPushSubs = () => hashAll<PushSub>(PUSH_KEY, "push");
export const savePushSub = (id: string, s: PushSub | null) => hashSet(PUSH_KEY, "push", id, s);

/** Saves a new alert only if no alert with this id exists yet. Returns true if it was new. */
export async function addAlertIfNew(a: Alert): Promise<boolean> {
  if (storageMode() === "redis") return (await redis<number>(["HSETNX", ALERTS_KEY, a.id, JSON.stringify(a)])) === 1;
  const all = await listAlerts();
  if (all[a.id]) return false;
  await saveAlert(a);
  return true;
}

/* ---------------- website stats (no cookies: visitors counted by a daily anonymous hash) ---------------- */

export type DayStats = { date: string; views: number; visitors: number; installs: number; appOpens: number };
const statKey = (d: string) => `asran:stats:${d}`;
const visitorKey = (d: string) => `asran:visitors:${d}`;

export async function recordStat(date: string, field: "views" | "installs" | "appOpens", visitorId: string | null) {
  if (storageMode() === "redis") {
    await redis(["HINCRBY", statKey(date), field, 1]);
    if (visitorId) await redis(["PFADD", visitorKey(date), visitorId]);
    return;
  }
  const data = (await readFile()) as FileShape & { stats?: Record<string, DayStats & { ids?: string[] }> };
  const stats = data.stats ?? {};
  const row = stats[date] ?? { date, views: 0, visitors: 0, installs: 0, appOpens: 0, ids: [] };
  row[field] += 1;
  if (visitorId && !row.ids!.includes(visitorId)) row.ids!.push(visitorId);
  row.visitors = row.ids!.length;
  stats[date] = row;
  (data as Record<string, unknown>).stats = stats;
  await writeFile(data);
}

export async function readStats(dates: string[]): Promise<{ days: DayStats[]; uniqueVisitors: number }> {
  if (storageMode() === "redis") {
    const days = await Promise.all(
      dates.map(async (date) => {
        const flat = await redis<string[]>(["HGETALL", statKey(date)]);
        const m: Record<string, number> = {};
        for (let i = 1; i < flat.length; i += 2) m[flat[i - 1]] = Number(flat[i]);
        const visitors = await redis<number>(["PFCOUNT", visitorKey(date)]);
        return { date, views: m.views ?? 0, visitors, installs: m.installs ?? 0, appOpens: m.appOpens ?? 0 };
      }),
    );
    const uniqueVisitors = dates.length ? await redis<number>(["PFCOUNT", ...dates.map(visitorKey)]) : 0;
    return { days, uniqueVisitors };
  }
  const data = (await readFile()) as FileShape & { stats?: Record<string, DayStats & { ids?: string[] }> };
  const all = new Set<string>();
  const days = dates.map((date) => {
    const r = data.stats?.[date];
    r?.ids?.forEach((i) => all.add(i));
    return { date, views: r?.views ?? 0, visitors: r?.visitors ?? 0, installs: r?.installs ?? 0, appOpens: r?.appOpens ?? 0 };
  });
  return { days, uniqueVisitors: all.size };
}

/* ---------------- customer reviews ---------------- */

export type Review = {
  id: string; // `${code}:${serviceDate}`
  code: string;
  serviceDate: string;
  rating: number; // 1-5
  comment: string;
  /** Customer said we may post it on the website with their first name. */
  publicOk: boolean;
  firstName: string;
  area: string;
  createdAt: string;
  updatedAt: string;
  /** Owner chose to show it on the homepage. */
  featured: boolean;
};

const REVIEWS_KEY = "asran:reviews";

export async function listReviews(): Promise<Review[]> {
  if (storageMode() === "redis") {
    const flat = await redis<string[]>(["HGETALL", REVIEWS_KEY]);
    const out: Review[] = [];
    for (let i = 1; i < flat.length; i += 2) out.push(JSON.parse(flat[i]) as Review);
    return out;
  }
  const data = (await readFile()) as FileShape & { reviews?: Record<string, Review> };
  return Object.values(data.reviews ?? {});
}

export async function saveReview(r: Review): Promise<void> {
  if (storageMode() === "redis") {
    await redis(["HSET", REVIEWS_KEY, r.id, JSON.stringify(r)]);
    return;
  }
  const data = (await readFile()) as FileShape & { reviews?: Record<string, Review> };
  (data as Record<string, unknown>).reviews = { ...(data.reviews ?? {}), [r.id]: r };
  await writeFile(data);
}
