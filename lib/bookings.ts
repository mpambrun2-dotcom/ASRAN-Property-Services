import "server-only";
import type { Settings } from "./config";
import { addDays, buildQuote, currentPhase, cutPrice, money, normalizeHouseNumber, prepaidCut, todayInSask, weekLabel } from "./pricing";
import { zoneAt } from "./zones";
import { getLocks, getSettings, listBookings, listHomes, saveBooking, saveSettings, getBooking, withLock } from "./store";
import { yardEstimate, yardOf, type YardSize } from "./homes";
import { firstWeek, seasonWeeks, weekHasRoom, weekSpots, weekStart, zoneCentre, type DayLock, type PlanContext } from "./planner";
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

export function activeHomes(bookings: Booking[]): Set<string> {
  return new Set(bookings.filter((b) => ACTIVE.includes(b.status)).map((b) => b.houseNumber));
}

/** Homes holding or paid for a pre-booking (counts toward the 100). */
export function prebookHomes(bookings: Booking[]): Set<string> {
  return new Set(bookings.filter((b) => ACTIVE.includes(b.status) && b.plan === "prebook").map((b) => b.houseNumber));
}

/**
 * Pre-booking ($40) stays open until 100 homes have it, even after the regular season opens.
 * Before the opening week starts, the first cut is in the opening week. Once the opening week has started,
 * the customer picks a week for their first cut, or, if the regular weeks aren't open yet, it's booked
 * automatically in the first week with room when the owner opens them.
 */
export function prebookOpen(settings: Settings, bookings: Booking[], today: string) {
  return prebookHomes(bookings).size < settings.homeCap && today <= settings.calendarEnd;
}

/** Pre-booking customers pick the week for their first cut (the opening week has already started). */
export function prebookPicksWeek(settings: Settings, today: string) {
  return today >= firstWeek(settings);
}

/** Weeks customers can book at the regular price (after week 1, not over). */
export function regularWeeks(settings: Settings, today: string) {
  const w1 = firstWeek(settings);
  return seasonWeeks(settings).filter((w) => w > w1 && addDays(w, 4) >= today);
}

export function publicAvailability(settings: Settings, bookings: Booking[], locks: Record<string, DayLock>, opts: { weeks?: boolean } = {}, now = new Date()) {
  const today = todayInSask(now);
  const ctx: PlanContext = { settings, bookings, locks };
  const pre = prebookHomes(bookings);
  const homes = activeHomes(bookings);
  const w1 = firstWeek(settings);
  return {
    seasonYear: settings.seasonYear,
    phase: currentPhase(settings),
    today,
    openingDay: settings.openingDay,
    calendarStart: settings.calendarStart,
    calendarEnd: settings.calendarEnd,
    homeCap: settings.homeCap,
    homesBooked: homes.size,
    homesLeft: Math.max(0, settings.homeCap - pre.size),
    holdHours: settings.holdHours,
    maxCutsPerBooking: settings.maxCutsPerBooking,
    bookingOpen: settings.bookingOpen,
    regularOpen: settings.regularOpen,
    prices: settings.prices,
    etransferEmail: settings.etransferEmail,
    zones: settings.zones,
    prebook: {
      week: w1,
      label: weekLabel(w1, { year: true }),
      cap: settings.homeCap,
      booked: pre.size,
      left: Math.max(0, settings.homeCap - pre.size),
      open: prebookOpen(settings, bookings, today),
      pickWeek: prebookPicksWeek(settings, today),
    },
    /** Regular weeks with how many homes each can still take (only once the regular season is open). */
    weeks:
      opts.weeks && settings.regularOpen
        ? regularWeeks(settings, today).map((w) => ({ week: w, label: weekLabel(w), spots: weekSpots(ctx, w, today) }))
        : [],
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
    queued: !!b.queued,
    etransferEmail: settings.etransferEmail,
    holdHours: settings.holdHours,
    canSchedule: b.status === "confirmed" && (b.credits ?? 0) > 0 && settings.regularOpen && !b.queued,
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
  plan: BookingPlan;
  /** The week chosen (Monday). Pre-booking: always week 1. Queued regular bookings: none. */
  week: string | null;
  /** Prepaid plan: how many cuts to pay for. */
  cutCount: number;
  /** Customer accepted the $55 price after pre-booking filled. */
  acceptRegular: boolean;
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
    acceptRegular: body.acceptRegular === true,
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
    const w1 = firstWeek(settings);
    let weeks: string[] = [];
    let queued = false;
    const plan = input.plan;
    let cutCount = plan === "prebook" ? 2 : plan === "one-time" ? 1 : input.cutCount;

    if (plan === "prebook") {
      if (mine.some((b) => b.plan === "prebook")) throw new BookingError(`House #${input.houseNumber.replace(/^#/, "")} is already pre-booked.`, "houseNumber");
      if (!prebookOpen(settings, bookings, today))
        throw new BookingError(`Pre-booking is full. Cuts are now ${money(cutPrice(input.customerType, "one-time", settings))}${input.customerType === "residential" ? ` (${money(cutPrice("residential", "one-time", settings, "large"))} for large yards)` : ""}.`, "prebookFull");
      if (!prebookPicksWeek(settings, today)) weeks = [w1];
      else if (!settings.regularOpen) queued = true; // first $40 cut booked when the regular season opens
      else {
        // Opening week has started: the first $40 cut goes in a week the customer picks.
        const open = regularWeeks(settings, today);
        if (!input.week || !open.includes(input.week)) throw new BookingError("Please choose a week for your first cut.", "week");
        if (!weekHasRoom(ctx, input.week, zone.id, input.lat!, input.lng!, today, yard === "large"))
          throw new BookingError(`The week of ${weekLabel(input.week)} just filled up. Please pick another week.`, "week");
        weeks = [input.week];
      }
    } else {
      if (plan === "prepaid" && (cutCount < 2 || cutCount > settings.maxCutsPerBooking))
        throw new BookingError(`Choose between 2 and ${settings.maxCutsPerBooking} prepaid cuts.`, "cutCount");
      // Until 100 homes have pre-booked, new homes get the $40 pre-booking.
      if (prebookOpen(settings, bookings, today) && !mine.some((b) => b.plan === "prebook"))
        throw new BookingError("Pre-booking at $40 is still open, so you get the pre-booking price.", "plan");
      if (!settings.regularOpen) {
        if (!input.acceptRegular) throw new BookingError(`Pre-booking is full. Please confirm you want to book at the regular price.`, "prebookFull");
        queued = true; // routed from week 2 once the regular season opens
      } else {
        const open = regularWeeks(settings, today);
        if (!input.week || !open.includes(input.week)) throw new BookingError("Please choose a week.", "week");
        if (mine.some((b) => b.cuts.some((c) => weekStart(c.date) === input.week)))
          throw new BookingError(`House #${input.houseNumber.replace(/^#/, "")} is already booked that week. Please pick another week.`, "week");
        if (!weekHasRoom(ctx, input.week, zone.id, input.lat!, input.lng!, today, yard === "large"))
          throw new BookingError(`The week of ${weekLabel(input.week)} just filled up. Please pick another week.`, "week");
        weeks = [input.week];
      }
    }
    cutCount = Math.max(cutCount, weeks.length);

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
      queued,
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
            (plan === "prebook"
              ? weeks.length
                ? `Pre-booking created: week of ${weekLabel(weeks[0], { year: true })} plus 1 prepaid cut.`
                : `Pre-booking created ($40 cuts): first cut booked automatically when the regular season opens, plus 1 prepaid cut.`
              : queued
                ? `Booked at the regular price after pre-booking filled: ${quote.cutCount} cut(s), to be scheduled from week 2 when the regular season opens.`
                : `Booked: week of ${weekLabel(weeks[0], { year: true })}${quote.credits ? ` plus ${quote.credits} prepaid cut(s)` : ""}.`) +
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
    if (!settings.regularOpen) throw new BookingError("The regular season isn't open yet. We'll email you as soon as you can pick your week.");
    if (!regularWeeks(settings, today).includes(week)) throw new BookingError("Please choose a week.", "week");
    const sameHouse = bookings.filter((x) => ACTIVE.includes(x.status) && x.houseNumber === b.houseNumber);
    if (sameHouse.some((x) => x.cuts.some((c) => weekStart(c.date) === week))) throw new BookingError("This home already has a cut booked that week.", "week");
    const zone = settings.zones.find((z) => z.id === b.zoneId);
    const centre = zone ? zoneCentre(zone) : ([53.7, -109.95] as [number, number]);
    if (!weekHasRoom({ settings, bookings, locks }, week, b.zoneId, b.lat ?? centre[0], b.lng ?? centre[1], today, b.yard === "large"))
      throw new BookingError(`The week of ${weekLabel(week)} is full. Please pick another week.`, "week");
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

/** First regular week (from week 2, not past) that still has room for this home. */
export function firstOpenWeekFor(b: Booking, ctx: PlanContext, today: string): string | null {
  const zone = ctx.settings.zones.find((z) => z.id === b.zoneId);
  const centre = zone ? zoneCentre(zone) : ([53.7, -109.95] as [number, number]);
  for (const w of regularWeeks(ctx.settings, today)) {
    if (b.cuts.some((c) => weekStart(c.date) === w)) continue;
    if (weekHasRoom(ctx, w, b.zoneId, b.lat ?? centre[0], b.lng ?? centre[1], today, b.yard === "large")) return w;
  }
  return null;
}

/** A paid queued booking gets its first cut put into the first regular week with room. Returns the updated booking, or null. */
export function placeQueued(b: Booking, ctx: PlanContext, now = new Date()): Booking | null {
  if (!b.queued || b.status !== "confirmed" || !(b.credits ?? 0) || !ctx.settings.regularOpen) return null;
  const week = firstOpenWeekFor(b, ctx, todayInSask(now));
  if (!week) return null;
  const left = (b.credits ?? 0) - 1;
  return {
    ...b,
    queued: false,
    cuts: [...b.cuts, prepaidCut(week, b, ctx.settings)],
    credits: left,
    updatedAt: now.toISOString(),
    history: [...b.history, { at: now.toISOString(), event: `Regular season opened: first cut booked for the week of ${weekLabel(week, { year: true })}. ${left} prepaid cut(s) left.` }],
  };
}

/** Owner opens the regular season: $55 weeks go on sale, and paid customers who booked after pre-booking filled get their first week. */
export async function openRegularSeason(now = new Date()): Promise<{ placed: Booking[]; notPlaced: Booking[] }> {
  return withLock(async () => {
    const { settings, bookings, locks } = await loadAll();
    const next: Settings = { ...settings, regularOpen: true, regularOpenedAt: settings.regularOpenedAt ?? now.toISOString() };
    await saveSettings(next);
    const list = [...bookings];
    const placed: Booking[] = [];
    const notPlaced: Booking[] = [];
    for (const b of [...list].filter((x) => x.queued && x.status === "confirmed").sort((x, y) => x.createdAt.localeCompare(y.createdAt))) {
      const ctx: PlanContext = { settings: next, bookings: list, locks };
      const u = placeQueued(b, ctx, now);
      if (!u) {
        notPlaced.push(b);
        continue;
      }
      await saveBooking(u);
      list[list.findIndex((x) => x.code === b.code)] = u;
      placed.push(u);
    }
    return { placed, notPlaced };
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
