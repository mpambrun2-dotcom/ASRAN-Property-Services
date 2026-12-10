import { BUSINESS, type Settings } from "./config";
import type { BookedCut, CustomerType } from "./types";

/** Instant when pre-booking pricing ends (opening day at openingTime, Saskatchewan time). */
export function openingInstant(settings: Settings): Date | null {
  if (!settings.openingDay) return null;
  return new Date(`${settings.openingDay}T${settings.openingTime}:00${BUSINESS.utcOffset}`);
}

export function currentPhase(settings: Settings, now = new Date()): "prebook" | "regular" {
  const opening = openingInstant(settings);
  if (!opening) return "prebook";
  return now.getTime() >= opening.getTime() ? "regular" : "prebook";
}

/** Normalizes a house number so "12 a", "#12A" and "12-A" count as the same home. */
export function normalizeHouseNumber(value: string): string {
  return value.toUpperCase().replace(/^#/, "").replace(/[^A-Z0-9]/g, "");
}

export type QuoteInput = {
  customerType: CustomerType;
  dates: string[];
  addons: { trim: boolean; blow: boolean };
  /** How many first-cut-price cuts this house number has already used in active bookings. */
  firstCutsAlreadyUsed: number;
  phase: "prebook" | "regular";
};

export type Quote = {
  cuts: BookedCut[];
  subtotal: number;
  addonTotal: number;
  total: number;
  firstCutsApplied: number;
  addonPerCut: number;
};

export function buildQuote(input: QuoteInput, settings: Settings): Quote {
  const p = settings.prices;
  const addonPerCut = (input.addons.trim ? p.addonTrim : 0) + (input.addons.blow ? p.addonBlow : 0);
  const sorted = [...input.dates].sort();
  let firstLeft = Math.max(0, p.prebookResidentialFirstCount - input.firstCutsAlreadyUsed);
  let firstCutsApplied = 0;

  const cuts: BookedCut[] = sorted.map((date) => {
    let basePrice: number;
    let priceTier: BookedCut["priceTier"];
    if (input.phase === "regular") {
      basePrice = input.customerType === "business" ? p.regularBusiness : p.regularResidential;
      priceTier = "regular";
    } else if (input.customerType === "business") {
      basePrice = p.prebookBusiness;
      priceTier = "prebook";
    } else if (firstLeft > 0) {
      basePrice = p.prebookResidentialFirst;
      priceTier = "first";
      firstLeft -= 1;
      firstCutsApplied += 1;
    } else {
      basePrice = p.prebookResidentialAfter;
      priceTier = "prebook";
    }
    return { date, basePrice, priceTier, addonTotal: addonPerCut, total: basePrice + addonPerCut, status: "scheduled" };
  });

  const subtotal = cuts.reduce((sum, c) => sum + c.basePrice, 0);
  const addonTotal = cuts.reduce((sum, c) => sum + c.addonTotal, 0);
  return { cuts, subtotal, addonTotal, total: subtotal + addonTotal, firstCutsApplied, addonPerCut };
}

export function money(value: number): string {
  return `$${value.toFixed(value % 1 === 0 ? 0 : 2)}`;
}

/* ---------- date helpers (dates are plain YYYY-MM-DD strings, no time zone) ---------- */

export function parseDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatISO(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = parseDate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return formatISO(d);
}

export function weekday(date: string): number {
  return parseDate(date).getUTCDay();
}

export function todayInSask(now = new Date()): string {
  const shifted = new Date(now.getTime() - 6 * 60 * 60 * 1000);
  return formatISO(shifted);
}

export function prettyDate(date: string, opts: Intl.DateTimeFormatOptions = {}): string {
  return parseDate(date).toLocaleDateString("en-CA", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...opts,
  });
}

export function prettyDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-CA", {
    timeZone: BUSINESS.timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Whether customers may request this date at all (season window, operating days, blackout, not in the past). */
export function isBookableDate(date: string, settings: Settings, now = new Date()): boolean {
  if (date < settings.calendarStart || date > settings.calendarEnd) return false;
  if (settings.openingDay && date < settings.openingDay) return false;
  if (!settings.operatingDays.includes(weekday(date))) return false;
  if (settings.blackoutDates.includes(date)) return false;
  // A date stands for its week. The week stays bookable while any day in it is still open
  // (each day's route locks at 6 AM the day before); late bookings go on the best remaining day.
  return weekHasOpenDay(date, settings, now);
}

/** Is any work day in this date's week (Mon-Sun) still unlocked? */
export function weekHasOpenDay(date: string, settings: Settings, now = new Date()): boolean {
  const today = todayInSask(now);
  const wd = weekday(date);
  const monday = addDays(date, wd === 0 ? -6 : 1 - wd);
  for (let i = 0; i < 7; i++) {
    const d = addDays(monday, i);
    if (d < settings.calendarStart || d > settings.calendarEnd) continue;
    if (settings.openingDay && d < settings.openingDay) continue;
    if (!settings.operatingDays.includes(weekday(d)) || settings.blackoutDates.includes(d)) continue;
    if (d <= today) continue;
    if (now.getTime() >= new Date(`${addDays(d, -1)}T${settings.lockTime ?? "06:00"}:00-06:00`).getTime()) continue;
    return true;
  }
  return false;
}
