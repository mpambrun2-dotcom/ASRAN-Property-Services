import type { Settings } from "./config";
import { addDays, todayInSask, weekday } from "./pricing";
import type { BookedCut, Booking, BookingKind, CustomerType } from "./types";

/*
 * Season rules (see the project's "ASRAN Booking and Routing Rules").
 * Customers book WEEKS (each stored as that week's Monday). Days are worked out by the planner.
 */

export const ACTIVE: Booking["status"][] = ["pending", "confirmed"];

export function mondayOf(date: string) {
  const d = weekday(date);
  return addDays(date, d === 0 ? -6 : 1 - d);
}
export function week1(settings: Settings) {
  return mondayOf(settings.calendarStart);
}
export function week2(settings: Settings) {
  return addDays(week1(settings), 7);
}
export function seasonWeeks(settings: Settings): string[] {
  const out: string[] = [];
  for (let w = week1(settings); w <= settings.calendarEnd; w = addDays(w, 7)) out.push(w);
  return out;
}
export function weekLabel(monday: string) {
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-CA", { timeZone: "UTC", ...o });
  const fri = addDays(monday, 4);
  const sameMonth = monday.slice(5, 7) === fri.slice(5, 7);
  return `${fmt(monday, { month: "short", day: "numeric" })} to ${sameMonth ? fmt(fri, { day: "numeric" }) : fmt(fri, { month: "short", day: "numeric" })}`;
}

export type Mode = "prebook" | "waitlist" | "regular";

export function prebookCount(bookings: Booking[]) {
  return bookings.filter((b) => ACTIVE.includes(b.status) && (b.kind ?? (b.phase === "prebook" ? "prebook" : "regular")) === "prebook").length;
}

/** What the booking page offers right now. Pre-booking also closes if week 1 has no room left on its work days. */
export function seasonMode(settings: Settings, bookings: Booking[], week1Full = false): Mode {
  if (settings.regularSeasonOpen) return "regular";
  return prebookCount(bookings) >= settings.homeCap || week1Full ? "waitlist" : "prebook";
}

/** Cuts booked in each week (pending + paid), by Monday. */
export function weekLoad(bookings: Booking[]): Record<string, number> {
  const load: Record<string, number> = {};
  for (const b of bookings) {
    if (!ACTIVE.includes(b.status)) continue;
    for (const c of b.cuts) if (c.date && c.status !== "skipped") load[c.date] = (load[c.date] ?? 0) + 1;
  }
  return load;
}

/** A week can take bookings while it has a work day today or later. */
export function weekStillRunning(monday: string, settings: Settings, now = new Date()) {
  const today = todayInSask(now);
  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i);
    if (settings.operatingDays.includes(weekday(d)) && !settings.blackoutDates.includes(d) && d >= today && d <= settings.calendarEnd) return true;
  }
  return false;
}

/** Weeks a new booking (or a prepaid cut) may go into. */
export function openWeeks(settings: Settings, bookings: Booking[], purpose: "prebook" | "regular" | "credit-prebook" | "credit", now = new Date()) {
  const load = weekLoad(bookings);
  const first = purpose === "prebook" ? week1(settings) : week2(settings);
  return seasonWeeks(settings).filter((w) => {
    if (purpose === "prebook" && w !== week1(settings)) return false;
    if (w < first) return false;
    if (!weekStillRunning(w, settings, now)) return false;
    return (load[w] ?? 0) < settings.weeklyCap;
  });
}

export type QuoteInput = {
  kind: BookingKind;
  customerType: CustomerType;
  /** Weeks chosen now (Mondays). prebook: week 1. waitlist: none. regular: the first cut's week. business: 1+ weeks. */
  weeks: string[];
  /** Regular residential only: how many cuts paid up front (1 = one-time). */
  prepaidCount: number;
  addons: { trim: boolean; blow: boolean };
};

export type SeasonQuote = { cuts: BookedCut[]; total: number; addonPerCut: number; perCut: number; loyalty: boolean };

export function quote(input: QuoteInput, settings: Settings): SeasonQuote {
  const p = settings.prices;
  const addonPerCut = (input.addons.trim ? p.addonTrim : 0) + (input.addons.blow ? p.addonBlow : 0);
  const cut = (date: string, base: number, tier: BookedCut["priceTier"], prepaid = false): BookedCut => ({
    date,
    basePrice: base,
    priceTier: tier,
    addonTotal: addonPerCut,
    total: base + addonPerCut,
    status: "scheduled",
    ...(prepaid ? { prepaid: true } : {}),
  });
  let cuts: BookedCut[] = [];
  let perCut = p.regularResidential;
  if (input.kind === "business") {
    perCut = p.regularBusiness;
    cuts = [...new Set(input.weeks)].sort().map((w) => cut(w, p.regularBusiness, "regular"));
  } else if (input.kind === "prebook") {
    perCut = p.prebookResidentialFirst;
    const n = Math.max(1, p.prebookResidentialFirstCount);
    cuts = [cut(input.weeks[0] ?? "", perCut, "first"), ...Array.from({ length: n - 1 }, () => cut("", perCut, "first", true))];
  } else if (input.kind === "waitlist") {
    cuts = [cut("", p.regularResidential, "regular")];
  } else {
    const n = Math.max(1, Math.min(24, Math.floor(input.prepaidCount || 1)));
    cuts = [cut(input.weeks[0] ?? "", p.regularResidential, "regular"), ...Array.from({ length: n - 1 }, () => cut("", p.regularResidential, "regular", true))];
  }
  const total = cuts.reduce((s, c) => s + c.total, 0);
  const loyalty = cuts.length > 1 && input.kind !== "business";
  return { cuts, total, addonPerCut, perCut, loyalty };
}
