import "server-only";
import type { Settings } from "./config";
import { addDays, buildQuote, money, normalizeHouseNumber, prepaidCut, todayInSask, weekLabel, weeksLabel } from "./pricing";
import { zoneAt } from "./zones";
import { getLocks, getSettings, listBookings, listHomes, saveBooking, getBooking, withLock } from "./store";
import { yardEstimate, yardOf, type YardSize } from "./homes";
import { seasonWeeks, weekHasRoom, weekSpots, weekStart, zoneCentre, type DayLock, type PlanContext } from "./planner";
import type { Booking, BookingPlan, CustomerType, PublicBooking } from "./types";

const ACTIVE: Booking["status"][] = ["pending", "confirmed"];

/** Releases unpaid bookings whose hold time has run out. */
export async function refreshExpired(bookings: Booking[], now = new Date()): Promise<Booking[]> {
  const out: Booking[] = [];
  for (const b of bookings) {
    if (b.status === "pending" && b.holdExpiresAt && new Date(b.holdExpiresAt).getTime() <= now.getTime()) {
      const updated: Booking = {
        ...b,
        status: "expired",
        updatedAt: now.toISOString(),
        history: [...b.history, { at: now.toISOString(), event: "Hold expired - no e-transfer matched in time. Spot released." }],
      };
      await saveBooking(updated);
      out.push(updated);
    } else {
      out.push(b);
    }
  }
  return out;
}

export async function loadAll(): Promise<{ settings: Settings; bookings: Booking[]; locks: Record<string, DayLock> }> {
  const [settings, raw, locks] = await Promise.all([getSettings(), listBookings(), getLocks()]);
  const bookings = await refreshExpired(raw);
  return { settings, bookings, locks };
}

/** Where a home is and how big its yard is, for checking whether a week has room for it. */
export type HomeSpot = { zoneId: string; lat: number; lng: number; large: boolean };

/** Weeks sold at the pre-booking price (the first weeks of the season). */
export function prebookWeekList(settings: Settings) {
  return seasonWeeks(settings).slice(0, settings.prebookWeeks);
}

/** Cuts held or paid for at the pre-booking price (counts toward the 200). */
export function prebookCount(bookings: Booking[]) {
  return bookings.filter((b) => ACTIVE.includes(b.status) && b.plan === "prebook").length;
}

export type OpenWeek = { week: string; prebook: boolean };

/**
 * Weeks on sale right now, worked out from what's booked (nobody has to open them):
 *  - The pre-booking weeks are on sale together until they're full.
 *  - After that, one new week goes on sale at a time: the next one opens when the one before it is full.
 *  - A week that has already started stays on sale while it has room, alongside the next week, so customers
 *    are never limited to the last days of the current week.
 * Pass `home` to check room for that home (a large yard needs 1.5 spots on one day); otherwise any room counts.
 */
export function openWeeks(ctx: PlanContext, today: string, home?: HomeSpot): OpenWeek[] {
  const { settings, bookings } = ctx;
  const room = (w: string) => (home ? weekHasRoom(ctx, w, home.zoneId, home.lat, home.lng, today, home.large) : weekSpots(ctx, w, today) > 0);
  const live = seasonWeeks(settings).filter((w) => addDays(w, 4) >= today);
  const pre = new Set(prebookWeekList(settings));
  const out: OpenWeek[] = [];
  if (prebookCount(bookings) < settings.homeCap) for (const w of live) if (pre.has(w) && room(w)) out.push({ week: w, prebook: true });
  if (out.some((o) => o.week > today)) return out;
  for (const w of live) {
    if (pre.has(w) || !room(w)) continue;
    out.push({ week: w, prebook: false });
    if (w > today) break;
  }
  return out;
}

export function publicAvailability(settings: Settings, bookings: Booking[], locks: Record<string, DayLock>, opts: { home?: HomeSpot } = {}, now = new Date()) {
  const today = todayInSask(now);
  const ctx: PlanContext = { settings, bookings, locks };
  const preWeeks = prebookWeekList(settings);
  const weeks = openWeeks(ctx, today, opts.home).map((o) => ({ ...o, label: weekLabel(o.week), spots: Math.max(1, weekSpots(ctx, o.week, today)) }));
  // Spots really left: under the 200 limit and on the days themselves (a large yard uses 1.5 spots).
  const room = preWeeks.filter((w) => addDays(w, 4) >= today).reduce((n, w) => n + weekSpots(ctx, w, today), 0);
  const left = Math.max(0, Math.min(settings.homeCap - prebookCount(bookings), room));
  return {
    seasonYear: settings.seasonYear,
    today,
    calendarStart: settings.calendarStart,
    calendarEnd: settings.calendarEnd,
    holdHours: settings.holdHours,
    maxCutsPerBooking: settings.maxCutsPerBooking,
    bookingOpen: settings.bookingOpen,
    prices: settings.prices,
    etransferEmail: settings.etransferEmail,
    zones: settings.zones,
    prebook: {
      label: preWeeks.length ? weeksLabel(preWeeks[0], preWeeks[preWeeks.length - 1]) : "",
      cap: settings.homeCap,
      left,
      open: left > 0,
    },
    /** Weeks on sale now. */
    weeks,
  };
}

export type Availability = ReturnType<typeof publicAvailability>;

export function toPublic(b: Booking, settings: Settings): PublicBooking {
  return {
    code: b.code,
    status: b.status,
    holdExpiresAt: b.holdExpiresAt,
    phase: b.phase,
    customerType: b.customerType,
    houseNumberDisplay: b.houseNumberDisplay,
    zoneId: b.zoneId,
    name: b.name,
    addons: b.addons,
    cuts: b.cuts,
    total: b.total,
    createdAt: b.createdAt,
    yard: b.yard ?? "standard",
    plan: b.plan ?? "one-time",
    credits: b.credits ?? 0,
    prebooked: !!b.prebooked,
    loyalty: !!b.loyalty,
    etransferEmail: settings.etransferEmail,
    holdHours: settings.holdHours,
    canSchedule: b.status === "confirmed" && (b.credits ?? 0) > 0,
  };
}

function makeCode(existing: Set<string>): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no look-alike characters
  for (;;) {
    let code = "ASR-";
    for (let i = 0; i < 5; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
    if (!existing.has(code)) return code;
  }
}

export type CreateInput = {
  customerType: CustomerType;
  houseNumber: string;
  zoneId: string;
  area: string;
  directions: string;
  isHomeowner: boolean;
  homeownerName: string;
  homeId: string | null;
  lat: number | null;
  lng: number | null;
  dogs: boolean;
  access: string;
  name: string;
  businessName: string;
  email: string;
  phone: string;
  /** What the customer saw. The week decides the price: pre-booking weeks are always "prebook". */
  plan: BookingPlan;
  /** The week chosen (Monday). */
  week: string | null;
  /** Prepaid plan: how many cuts to pay for. */
  cutCount: number;
  addons: { trim: boolean; blow: boolean };
  notes: string;
  agreed: boolean;
};

export class BookingError extends Error {
  constructor(message: string, public field?: string) {
    super(message);
  }
}

function clean(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function parseCreateInput(body: Record<string, unknown>): CreateInput {
  const addons = (body.addons ?? {}) as Record<string, unknown>;
  const plan: BookingPlan = body.plan === "prebook" || body.plan === "prepaid" ? body.plan : "one-time";
  return {
    customerType: body.customerType === "business" ? "business" : "residential",
    houseNumber: clean(body.houseNumber, 40),
    zoneId: clean(body.zoneId, 40),
    area: clean(body.area, 80),
    directions: clean(body.directions, 500),
    isHomeowner: body.isHomeowner !== false,
    homeownerName: clean(body.homeownerName, 120),
    homeId: typeof body.homeId === "string" && /^[HA]\d{1,6}$/.test(body.homeId) ? body.homeId : null,
    lat: typeof body.lat === "number" && Math.abs(body.lat - 53.7) < 0.5 ? Math.round(body.lat * 1e6) / 1e6 : null,
    lng: typeof body.lng === "number" && Math.abs(body.lng + 110) < 0.6 ? Math.round(body.lng * 1e6) / 1e6 : null,
    dogs: body.dogs === true,
    access: clean(body.access, 300),
    name: clean(body.name, 120),
    businessName: clean(body.businessName, 120),
    email: clean(body.email, 160).toLowerCase(),
    phone: clean(body.phone, 40),
    plan,
    week: typeof body.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.week) ? body.week : null,
    cutCount: typeof body.cutCount === "number" && Number.isFinite(body.cutCount) ? Math.floor(body.cutCount) : 1,
    addons: { trim: addons.trim === true, blow: addons.blow === true },
    notes: clean(body.notes, 800),
    agreed: body.agreed === true,
  };
}

export async function createBooking(input: CreateInput, now = new Date()): Promise<Booking> {
  const houseNumber = normalizeHouseNumber(input.houseNumber);
  if (!houseNumber) throw new BookingError("Please enter your house number.", "houseNumber");
  if (!input.name) throw new BookingError("Please enter your name.", "name");
  if (!input.isHomeowner && !input.homeownerName) throw new BookingError("Please enter the name of the registered homeowner.", "homeownerName");
  if (input.lat === null || input.lng === null) throw new BookingError("Please tap your house on the map.", "pin");
  if (input.customerType === "business" && !input.businessName) throw new BookingError("Please enter the business name.", "businessName");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email))
    throw new BookingError("Please enter the email address you will send the e-transfer from.", "email");
  if (input.phone.replace(/\D/g, "").length < 10) throw new BookingError("Please enter a 10-digit phone number.", "phone");
  if (!input.agreed) throw new BookingError("Please read and accept the booking terms.", "agreed");

  return withLock(async () => {
    const { settings, bookings, locks } = await loadAll();
    const ctx: PlanContext = { settings, bookings, locks };
    const today = todayInSask(now);
    if (!settings.bookingOpen) throw new BookingError("Online booking is paused right now. Please email us.");

    const zone = settings.zones.find((z) => z.id === input.zoneId) ?? zoneAt(settings.zones, [input.lat!, input.lng!]);
    if (!zone) throw new BookingError("Please choose the colour zone for your area.", "zoneId");

    const mine = bookings.filter((b) => ACTIVE.includes(b.status) && b.houseNumber === houseNumber);
    // Yard size: the owner's setting for this home on the housing map, else estimated from the room around it.
    const homes = await listHomes();
    const tapped = input.homeId ? homes.find((h) => h.id === input.homeId) : undefined;
    const yard: YardSize = tapped ? yardOf(tapped, homes) : yardEstimate(homes, [input.lat!, input.lng!]);
    const plan = input.plan;
    const cutCount = plan === "prepaid" ? input.cutCount : 1;
    if (plan === "prepaid" && (cutCount < 2 || cutCount > settings.maxCutsPerBooking))
      throw new BookingError(`Choose between 2 and ${settings.maxCutsPerBooking} prepaid cuts.`, "cutCount");

    const open = openWeeks(ctx, today, { zoneId: zone.id, lat: input.lat!, lng: input.lng!, large: yard === "large" });
    if (!input.week) throw new BookingError("Please choose a week.", "week");
    if (mine.some((b) => b.cuts.some((c) => weekStart(c.date) === input.week)))
      throw new BookingError(`House #${input.houseNumber.replace(/^#/, "")} is already booked that week. Please pick another week.`, "week");
    const picked = open.find((o) => o.week === input.week);
    if (!picked) throw new BookingError(`The week of ${weekLabel(input.week)} isn't open for booking right now. Please pick another week.`, "week");
    // The price follows the week, so nobody pays a price they didn't see.
    if (picked.prebook !== (plan === "prebook")) throw new BookingError("The price for that week just changed. Please check it and book again.", "week");
    const weeks = [picked.week];

    const quote = buildQuote({ customerType: input.customerType, plan, weeks, cutCount, addons: input.addons, yard }, settings);
    const nowIso = now.toISOString();
    const booking: Booking = {
      code: makeCode(new Set(bookings.map((b) => b.code))),
      createdAt: nowIso,
      updatedAt: nowIso,
      status: "pending",
      holdExpiresAt: new Date(now.getTime() + settings.holdHours * 3600_000).toISOString(),
      phase: plan === "prebook" ? "prebook" : "regular",
      customerType: input.customerType,
      yard,
      houseNumber,
      houseNumberDisplay: input.houseNumber.replace(/^#\s*/, ""),
      zoneId: zone.id,
      area: input.area || `${zone.code}: ${zone.name}`,
      directions: input.directions,
      isHomeowner: input.isHomeowner,
      homeownerName: input.isHomeowner ? input.name : input.homeownerName,
      homeId: input.homeId,
      lat: input.lat,
      lng: input.lng,
      dogs: input.dogs,
      access: input.access,
      name: input.name,
      businessName: input.businessName,
      email: input.email,
      phone: input.phone,
      addons: input.addons,
      cuts: quote.cuts,
      plan,
      credits: quote.credits,
      creditValue: quote.creditValue,
      prebooked: plan === "prebook",
      loyalty: plan === "prepaid",
      total: quote.total,
      workerId: "ray",
      notes: input.notes,
      adminNotes: "",
      paidAt: null,
      paymentNote: "",
      history: [
        {
          at: nowIso,
          event:
            `${plan === "prebook" ? "Pre-booked" : "Booked"}: week of ${weekLabel(weeks[0], { year: true })}${quote.credits ? ` plus ${quote.credits} prepaid cut(s)` : ""}.` +
            ` Waiting for e-transfer of ${money(quote.total)} (hold ${settings.holdHours} hours).`,
        },
      ],
    };
    await saveBooking(booking);
    return booking;
  });
}

/** Put a prepaid cut into a week the customer picked. */
export async function scheduleCredit(code: string, week: string, by: "customer" | "owner", now = new Date()): Promise<Booking> {
  return withLock(async () => {
    const { settings, bookings, locks } = await loadAll();
    const b = bookings.find((x) => x.code === code);
    if (!b) throw new BookingError("Booking not found.");
    const today = todayInSask(now);
    if (b.status !== "confirmed") throw new BookingError("This booking isn't paid yet.");
    if (!(b.credits ?? 0)) throw new BookingError("There are no prepaid cuts left on this booking.");
    const sameHouse = bookings.filter((x) => ACTIVE.includes(x.status) && x.houseNumber === b.houseNumber);
    if (sameHouse.some((x) => x.cuts.some((c) => weekStart(c.date) === week))) throw new BookingError("This home already has a cut booked that week.", "week");
    const zone = settings.zones.find((z) => z.id === b.zoneId);
    const centre = zone ? zoneCentre(zone) : ([53.7, -109.95] as [number, number]);
    const ctx: PlanContext = { settings, bookings, locks };
    const home: HomeSpot = { zoneId: b.zoneId, lat: b.lat ?? centre[0], lng: b.lng ?? centre[1], large: b.yard === "large" };
    // The owner can use any week with room; customers use the weeks on sale.
    const ok = by === "owner" ? week >= weekStart(today) && seasonWeeks(settings).includes(week) && weekHasRoom(ctx, week, home.zoneId, home.lat, home.lng, today, home.large) : openWeeks(ctx, today, home).some((o) => o.week === week);
    if (!ok)
      throw new BookingError(`The week of ${weekLabel(week)} isn't open or has no room. Please pick another week.`, "week");
    const left = (b.credits ?? 0) - 1;
    const updated: Booking = {
      ...b,
      cuts: [...b.cuts, prepaidCut(week, b, settings)].sort((x, y) => x.date.localeCompare(y.date)),
      credits: left,
      updatedAt: now.toISOString(),
      history: [...b.history, { at: now.toISOString(), event: `Prepaid cut booked for the week of ${weekLabel(week, { year: true })} (by ${by}). ${left} prepaid cut(s) left.` }],
    };
    await saveBooking(updated);
    return updated;
  });
}

export async function updateBooking(code: string, change: (b: Booking) => Booking): Promise<Booking | null> {
  return withLock(async () => {
    const existing = await getBooking(code);
    if (!existing) return null;
    const updated = change(existing);
    updated.updatedAt = new Date().toISOString();
    await saveBooking(updated);
    return updated;
  });
}
