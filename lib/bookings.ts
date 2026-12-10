import "server-only";
import type { Settings } from "./config";
import { buildQuote, currentPhase, isBookableDate, normalizeHouseNumber, weekday, weekHasOpenDay } from "./pricing";
import { zoneAt } from "./zones";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
import { getLocks, getSettings, listBookings, saveBooking, getBooking, withLock } from "./store";
import { datesThatDontFit, zoneSpots, type DayLock } from "./planner";
import { ensureLocks } from "./schedule";
import type { Booking, CustomerType, PublicBooking } from "./types";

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
  const [settings, raw, rawLocks] = await Promise.all([getSettings(), listBookings(), getLocks()]);
  const fresh = await refreshExpired(raw);
  const { bookings, locks } = await ensureLocks(settings, fresh, rawLocks);
  return { settings, bookings, locks };
}

export function dayLoad(bookings: Booking[]): Record<string, number> {
  const load: Record<string, number> = {};
  for (const b of bookings) {
    if (!ACTIVE.includes(b.status)) continue;
    for (const c of b.cuts) {
      if (c.status === "skipped") continue;
      load[c.date] = (load[c.date] ?? 0) + 1;
    }
  }
  return load;
}

export function activeHomes(bookings: Booking[]): Set<string> {
  return new Set(bookings.filter((b) => ACTIVE.includes(b.status)).map((b) => b.houseNumber));
}

export function firstCutsUsed(bookings: Booking[], houseNumber: string): number {
  return bookings
    .filter((b) => ACTIVE.includes(b.status) && b.houseNumber === houseNumber)
    .reduce((n, b) => n + b.cuts.filter((c) => c.priceTier === "first").length, 0);
}

export function publicAvailability(settings: Settings, bookings: Booking[], locks?: Record<string, DayLock>) {
  const homes = activeHomes(bookings);
  return {
    seasonYear: settings.seasonYear,
    phase: currentPhase(settings),
    openingDay: settings.openingDay,
    openingTime: settings.openingTime,
    calendarStart: settings.calendarStart,
    calendarEnd: settings.calendarEnd,
    operatingDays: settings.operatingDays,
    blackoutDates: settings.blackoutDates,
    dailyCapacity: settings.dailyCapacity,
    lockTime: settings.lockTime,
    homeCap: settings.homeCap,
    homesBooked: homes.size,
    homesLeft: Math.max(0, settings.homeCap - homes.size),
    holdHours: settings.holdHours,
    maxCutsPerBooking: settings.maxCutsPerBooking,
    bookingOpen: settings.bookingOpen,
    prices: settings.prices,
    etransferEmail: settings.etransferEmail,
    dayLoad: dayLoad(bookings),
    zones: settings.zones,
    /** Homes each zone can still add on each of its days (only on the booking page). */
    zoneSpots: locks ? zoneSpots({ settings, bookings, locks }) : null,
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
  dates: string[];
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
    dates: Array.isArray(body.dates) ? [...new Set(body.dates.filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)))] : [],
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
  if (input.dates.length === 0) throw new BookingError("Please choose at least one cut date on the calendar.", "dates");

  return withLock(async () => {
    const { settings, bookings, locks } = await loadAll();
    if (!settings.bookingOpen) throw new BookingError("Online booking is paused right now. Please email us.");
    if (input.dates.length > settings.maxCutsPerBooking)
      throw new BookingError(`Please choose ${settings.maxCutsPerBooking} cut dates or fewer per booking.`, "dates");

    const zone = settings.zones.find((z) => z.id === input.zoneId) ?? (input.lat !== null && input.lng !== null ? zoneAt(settings.zones, [input.lat, input.lng]) : null);
    if (!zone) throw new BookingError("Please choose the colour zone for your area.", "zoneId");
    for (const d of input.dates) {
      if (!isBookableDate(d, settings, now)) throw new BookingError(`${d} is not an available service day.`, "dates");
      if (zone.day !== null && weekday(d) !== zone.day)
        throw new BookingError(`${zone.code} (${zone.name}) is serviced on ${DAY_NAMES[zone.day]}s. Please pick ${DAY_NAMES[zone.day]}s on the calendar.`, "dates");
    }
    const closedWeeks = input.dates.filter((d) => !weekHasOpenDay(d, settings, now));
    if (closedWeeks.length) throw new BookingError(`Every route for the week of ${closedWeeks.join(", ")} is already set. Please pick a later week.`, "dates");
    const full = datesThatDontFit({ settings, bookings, locks, now }, zone, input.lat, input.lng, input.dates);
    if (full.length) throw new BookingError(`These weeks just filled up for your area: ${full.join(", ")}. Please pick other weeks.`, "dates");

    const taken = new Set(
      bookings.filter((b) => ACTIVE.includes(b.status) && b.houseNumber === houseNumber).flatMap((b) => b.cuts.map((c) => c.date)),
    );
    const dupes = input.dates.filter((d) => taken.has(d));
    if (dupes.length) throw new BookingError(`House #${input.houseNumber.replace(/^#/, "")} is already booked on ${dupes.join(", ")}. Please remove those days.`, "dates");

    const homes = activeHomes(bookings);
    const isNewHome = !homes.has(houseNumber);
    const waitlist = isNewHome && homes.size >= settings.homeCap;

    const phase = currentPhase(settings, now);
    const quote = buildQuote(
      {
        customerType: input.customerType,
        dates: input.dates,
        addons: input.addons,
        firstCutsAlreadyUsed: firstCutsUsed(bookings, houseNumber),
        phase,
      },
      settings,
    );

    const nowIso = now.toISOString();
    const booking: Booking = {
      code: makeCode(new Set(bookings.map((b) => b.code))),
      createdAt: nowIso,
      updatedAt: nowIso,
      status: waitlist ? "waitlist" : "pending",
      holdExpiresAt: waitlist ? null : new Date(now.getTime() + settings.holdHours * 3600_000).toISOString(),
      phase,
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
      cuts: quote.cuts,
      total: quote.total,
      workerId: "ray",
      notes: input.notes,
      adminNotes: "",
      paidAt: null,
      paymentNote: "",
      history: [
        {
          at: nowIso,
          event: waitlist
            ? `Added to waitlist - all ${settings.homeCap} homes for the season are booked.`
            : `Booking created. Waiting for e-transfer of $${quote.total} (hold ${settings.holdHours} hours).`,
        },
      ],
    };
    await saveBooking(booking);
    return booking;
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
