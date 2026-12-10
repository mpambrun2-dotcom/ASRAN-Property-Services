import "server-only";
import type { Settings } from "./config";
import { normalizeHouseNumber, todayInSask } from "./pricing";
import { zoneAt } from "./zones";
import { getLocks, getSettings, listBookings, saveBooking, getBooking, withLock } from "./store";
import { weekSpots, weeksThatDontFit, weekStart, type DayLock } from "./planner";
import { ACTIVE, openWeeks, prebookCount, quote, seasonMode, seasonWeeks, week1, weekLabel, weekLoad, type Mode } from "./season";
import type { Booking, BookingKind, CustomerType, PublicBooking } from "./types";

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

export function week1IsFull(settings: Settings, bookings: Booking[], locks: Record<string, DayLock>, now = new Date()) {
  return (weekSpots({ settings, bookings, locks, now }, [week1(settings)])[week1(settings)] ?? 0) <= 0;
}

export function publicAvailability(settings: Settings, bookings: Booking[], locks?: Record<string, DayLock>) {
  const now = new Date();
  const mode = seasonMode(settings, bookings, locks && !settings.regularSeasonOpen ? week1IsFull(settings, bookings, locks, now) : false);
  const booked = prebookCount(bookings);
  const regularWeeks = openWeeks(settings, bookings, "regular", now);
  const spots = locks ? weekSpots({ settings, bookings, locks, now }, mode === "prebook" ? [week1(settings)] : regularWeeks) : null;
  return {
    seasonYear: settings.seasonYear,
    mode,
    /** kept for older pages */
    phase: mode === "regular" ? ("regular" as const) : ("prebook" as const),
    calendarStart: settings.calendarStart,
    calendarEnd: settings.calendarEnd,
    week1: week1(settings),
    week1Label: weekLabel(week1(settings)),
    homeCap: settings.homeCap,
    homesBooked: booked,
    homesLeft: Math.max(0, settings.homeCap - booked),
    weeklyCap: settings.weeklyCap,
    dailyCapacity: settings.dailyCapacity,
    holdHours: settings.holdHours,
    maxCutsPerBooking: settings.maxCutsPerBooking,
    bookingOpen: settings.bookingOpen,
    prices: settings.prices,
    etransferEmail: settings.etransferEmail,
    zones: settings.zones,
    /** Weeks a regular or business booking can pick now, with homes left (only on the booking page). */
    weeks: locks ? (mode === "prebook" ? [week1(settings)] : regularWeeks).map((w) => ({ monday: w, label: weekLabel(w), left: spots?.[w] ?? 0 })) : [],
  };
}

export type Availability = ReturnType<typeof publicAvailability>;

export function toPublic(b: Booking, settings: Settings): PublicBooking {
  return {
    code: b.code,
    status: b.status,
    holdExpiresAt: b.holdExpiresAt,
    phase: b.phase,
    kind: b.kind,
    loyalty: b.loyalty,
    customerType: b.customerType,
    houseNumberDisplay: b.houseNumberDisplay,
    zoneId: b.zoneId,
    name: b.name,
    addons: b.addons,
    cuts: b.cuts,
    total: b.total,
    createdAt: b.createdAt,
    etransferEmail: settings.etransferEmail,
    holdHours: settings.holdHours,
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
  /** "regular" bookings only: 1 = one-time cut, 2+ = prepaid cuts. */
  prepaidCount: number;
  /** The customer agreed to "Pre-booking is full. Cuts are now $55. Do you want to continue?" */
  acceptRegularPrice: boolean;
  weeks: string[];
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

const isMonday = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);

export function parseCreateInput(body: Record<string, unknown>): CreateInput {
  const addons = (body.addons ?? {}) as Record<string, unknown>;
  const weeksRaw = Array.isArray(body.weeks) ? body.weeks : Array.isArray(body.dates) ? body.dates : [];
  return {
    customerType: body.customerType === "business" ? "business" : "residential",
    prepaidCount: Math.max(1, Math.min(24, Math.floor(Number(body.prepaidCount) || 1))),
    acceptRegularPrice: body.acceptRegularPrice === true,
    weeks: [...new Set(weeksRaw.filter(isMonday).map((d) => weekStart(d)))],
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
    addons: { trim: addons.trim === true, blow: addons.blow === true },
    notes: clean(body.notes, 800),
    agreed: body.agreed === true,
  };
}

/** Which kind of booking this is right now, from the season mode and who's booking. */
export function kindFor(mode: Mode, customerType: CustomerType): BookingKind {
  if (customerType === "business") return mode === "waitlist" ? "waitlist" : "business";
  return mode === "prebook" ? "prebook" : mode === "waitlist" ? "waitlist" : "regular";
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
    if (!settings.bookingOpen) throw new BookingError("Online booking is paused right now. Please email us.");
    const zone = settings.zones.find((z) => z.id === input.zoneId) ?? zoneAt(settings.zones, [input.lat!, input.lng!]);
    if (!zone) throw new BookingError("Please choose the colour zone for your area.", "zoneId");

    const mode = seasonMode(settings, bookings, !settings.regularSeasonOpen && week1IsFull(settings, bookings, locks, now));
    const kind = kindFor(mode, input.customerType);
    const mine = bookings.filter((b) => ACTIVE.includes(b.status) && b.houseNumber === houseNumber);

    let weeks: string[] = [];
    if (kind === "prebook") {
      if (mine.some((b) => b.kind === "prebook")) throw new BookingError(`House #${input.houseNumber.replace(/^#/, "")} has already pre-booked.`, "houseNumber");
      weeks = [week1(settings)];
    } else if (kind === "waitlist") {
      if (!input.acceptRegularPrice) throw new BookingError(`Pre-booking is full. Cuts are now $${settings.prices.regularResidential}. Please confirm you want to continue.`, "acceptRegularPrice");
      weeks = [];
    } else {
      weeks = kind === "regular" ? input.weeks.slice(0, 1) : input.weeks.slice(0, settings.maxCutsPerBooking);
      if (!weeks.length) throw new BookingError("Please choose a week.", "weeks");
      const allowed = new Set(openWeeks(settings, bookings, "regular", now));
      const closed = weeks.filter((w) => !allowed.has(w));
      if (closed.length) throw new BookingError(`The week of ${closed.map(weekLabel).join(", ")} is full or no longer open. Please pick another week.`, "weeks");
    }
    if (weeks.length) {
      const taken = new Set(mine.flatMap((b) => b.cuts.filter((c) => c.date).map((c) => weekStart(c.date))));
      const dupes = weeks.filter((w) => taken.has(w));
      if (dupes.length) throw new BookingError(`House #${input.houseNumber.replace(/^#/, "")} is already booked the week of ${dupes.map(weekLabel).join(", ")}.`, "weeks");
      const load = weekLoad(bookings);
      const capped = weeks.filter((w) => (load[w] ?? 0) >= settings.weeklyCap);
      if (capped.length) throw new BookingError(`The week of ${capped.map(weekLabel).join(", ")} just filled up. Please pick another week.`, "weeks");
      const noFit = weeksThatDontFit({ settings, bookings, locks, now }, zone, input.lat, input.lng, weeks);
      if (noFit.length && kind === "prebook")
        throw new BookingError(`Week 1 just filled up, so pre-booking is closed. Cuts are now $${settings.prices.regularResidential}. Please go back and continue at the new price.`, "acceptRegularPrice");
      if (noFit.length) throw new BookingError(`The week of ${noFit.map(weekLabel).join(", ")} just filled up. Please pick another week.`, "weeks");
    }

    const q = quote({ kind, customerType: input.customerType, weeks, prepaidCount: kind === "regular" ? input.prepaidCount : 1, addons: input.addons }, settings);
    const nowIso = now.toISOString();
    const booking: Booking = {
      code: makeCode(new Set(bookings.map((b) => b.code))),
      createdAt: nowIso,
      updatedAt: nowIso,
      status: "pending",
      holdExpiresAt: new Date(now.getTime() + settings.holdHours * 3600_000).toISOString(),
      phase: kind === "prebook" ? "prebook" : "regular",
      kind,
      loyalty: q.loyalty,
      customerType: input.customerType,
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
      cuts: q.cuts,
      total: q.total,
      workerId: "ray",
      notes: input.notes,
      adminNotes: "",
      paidAt: null,
      paymentNote: "",
      history: [
        {
          at: nowIso,
          event:
            kind === "waitlist"
              ? `Booking created after pre-booking filled ($${q.total}, week 2 or later). Waiting for e-transfer (hold ${settings.holdHours} hours).`
              : `Booking created. Waiting for e-transfer of $${q.total} (hold ${settings.holdHours} hours).`,
        },
      ],
    };
    await saveBooking(booking);
    return booking;
  });
}

/** A customer picks the week for one of their prepaid cuts (from their booking page). */
export async function scheduleCredit(code: string, cutIndex: number, week: string, now = new Date()): Promise<Booking> {
  return withLock(async () => {
    const { settings, bookings, locks } = await loadAll();
    const b = bookings.find((x) => x.code === code);
    if (!b) throw new BookingError("Booking not found.");
    if (b.status !== "confirmed") throw new BookingError("You can pick weeks for prepaid cuts once your payment is confirmed.");
    const c = b.cuts[cutIndex];
    if (!c || c.date || !c.prepaid) throw new BookingError("That cut is already booked.");
    const monday = weekStart(week);
    const purpose = b.kind === "prebook" ? "credit-prebook" : "credit";
    if (!openWeeks(settings, bookings, purpose, now).includes(monday)) throw new BookingError("That week is full or not open. Please pick another week.");
    if (b.cuts.some((x) => x.date && weekStart(x.date) === monday)) throw new BookingError("You already have a cut that week.");
    const zone = settings.zones.find((z) => z.id === b.zoneId);
    if (zone && weeksThatDontFit({ settings, bookings, locks, now }, zone, b.lat, b.lng, [monday]).length) throw new BookingError("That week just filled up. Please pick another week.");
    const cuts = b.cuts.map((x, i) => (i === cutIndex ? { ...x, date: monday } : x));
    const next: Booking = { ...b, cuts, updatedAt: now.toISOString(), history: [...b.history, { at: now.toISOString(), event: `Prepaid cut booked for the week of ${weekLabel(monday)}.` }] };
    await saveBooking(next);
    return next;
  });
}

/** Ray opens the regular season: waitlisted paid customers go into week 2 onward, earliest paid first. */
export async function openRegularSeason(now = new Date()) {
  return withLock(async () => {
    const { settings, bookings, locks } = await loadAll();
    const waiting = bookings
      .filter((b) => b.kind === "waitlist" && ACTIVE.includes(b.status) && b.cuts.some((c) => !c.date))
      .sort((a, b) => (a.paidAt ?? a.createdAt).localeCompare(b.paidAt ?? b.createdAt));
    const placed: { code: string; week: string }[] = [];
    const unplaced: string[] = [];
    let current = [...bookings];
    for (const b of waiting) {
      const zone = settings.zones.find((z) => z.id === b.zoneId);
      const weeks = openWeeks(settings, current, "regular", now);
      const week = weeks.find((w) => !zone || !weeksThatDontFit({ settings, bookings: current, locks, now }, zone, b.lat, b.lng, [w]).length);
      if (!week) {
        unplaced.push(b.code);
        continue;
      }
      const cuts = b.cuts.map((c) => (!c.date ? { ...c, date: week } : c));
      const next: Booking = { ...b, cuts, updatedAt: now.toISOString(), history: [...b.history, { at: now.toISOString(), event: `Regular season opened: placed in the week of ${weekLabel(week)}.` }] };
      await saveBooking(next);
      current = current.map((x) => (x.code === b.code ? next : x));
      placed.push({ code: b.code, week });
    }
    return { placed, unplaced, today: todayInSask(now) };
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
