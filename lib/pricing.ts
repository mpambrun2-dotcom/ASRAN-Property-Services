import { BUSINESS, type Settings } from "./config";
import type { BookedCut, BookingPlan, CustomerType } from "./types";

/** Instant when pre-booking pricing ends (opening day at openingTime, Saskatchewan time). */
export function openingInstant(settings: Settings): Date | null {
  if (!settings.openingDay) return null;
  return new Date(`${settings.openingDay}T${settings.openingTime}:00${BUSINESS.utcOffset}`);
}

/** Pre-booking until the owner opens the regular season. */
export function currentPhase(settings: Pick<Settings, "regularOpen">): "prebook" | "regular" {
  return settings.regularOpen ? "regular" : "prebook";
}

/** Normalizes a house number so "12 a", "#12A" and "12-A" count as the same home. */
export function normalizeHouseNumber(value: string): string {
  return value.toUpperCase().replace(/^#/, "").replace(/[^A-Z0-9]/g, "");
}

export type QuoteInput = {
  customerType: CustomerType;
  plan: BookingPlan;
  /** Weeks booked now (Mondays). Pre-booking: week 1. One-time: one week. Prepaid: the first week (or none if queued). */
  weeks: string[];
  /** Total number of cuts being paid for (prepaid plan). Pre-booking is always 2, one-time is always 1. */
  cutCount: number;
  addons: { trim: boolean; blow: boolean };
  yard?: "standard" | "large";
};

export type Quote = {
  cuts: BookedCut[];
  /** Paid now, booked into a week later. */
  credits: number;
  creditValue: number;
  cutCount: number;
  basePrice: number;
  subtotal: number;
  addonTotal: number;
  total: number;
  addonPerCut: number;
};

/** Price of one cut. Large home yards pay the extra at the regular price; pre-booking and businesses don't change. */
export function cutPrice(customerType: CustomerType, plan: BookingPlan, settings: Pick<Settings, "prices">, yard: "standard" | "large" = "standard") {
  const p = settings.prices;
  if (plan === "prebook") return customerType === "business" ? p.prebookBusiness : p.prebookResidentialFirst;
  if (customerType === "business") return p.regularBusiness;
  return p.regularResidential + (yard === "large" ? (p.largeYardExtra ?? 10) : 0);
}

export function buildQuote(input: QuoteInput, settings: Pick<Settings, "prices">): Quote {
  const p = settings.prices;
  const addonPerCut = (input.addons.trim ? p.addonTrim : 0) + (input.addons.blow ? p.addonBlow : 0);
  const basePrice = cutPrice(input.customerType, input.plan, settings, input.yard);
  const cutCount = input.plan === "prebook" ? 2 : input.plan === "one-time" ? 1 : Math.max(1, Math.floor(input.cutCount));
  const weeks = [...new Set(input.weeks)].sort().slice(0, cutCount);
  const tier: BookedCut["priceTier"] = input.plan === "prebook" ? (input.customerType === "business" ? "prebook" : "first") : "regular";
  const cuts: BookedCut[] = weeks.map((date) => ({ date, basePrice, priceTier: tier, addonTotal: addonPerCut, total: basePrice + addonPerCut, status: "scheduled" }));
  const credits = cutCount - cuts.length;
  const subtotal = basePrice * cutCount;
  const addonTotal = addonPerCut * cutCount;
  return { cuts, credits, creditValue: basePrice + addonPerCut, cutCount, basePrice, subtotal, addonTotal, total: subtotal + addonTotal, addonPerCut };
}

/** A prepaid cut booked into a week: already paid, so it shows $0. */
export function prepaidCut(week: string, b: { creditValue?: number; addons: { trim: boolean; blow: boolean } }, settings: Pick<Settings, "prices">): BookedCut {
  const addonPerCut = (b.addons.trim ? settings.prices.addonTrim : 0) + (b.addons.blow ? settings.prices.addonBlow : 0);
  const value = b.creditValue ?? settings.prices.regularResidential + addonPerCut;
  return { date: week, basePrice: value - addonPerCut, priceTier: "prepaid", addonTotal: addonPerCut, total: 0, status: "scheduled" };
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
  if (!settings.operatingDays.includes(weekday(date))) return false;
  if (settings.blackoutDates.includes(date)) return false;
  if (date <= todayInSask(now)) return false;
  return true;
}

/** "May 3 - 7" style label for a week (Mon-Fri). */
export function weekLabel(monday: string, opts: { year?: boolean } = {}) {
  const fri = addDays(monday, 4);
  const a = parseDate(monday).toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "UTC" });
  const sameMonth = monday.slice(5, 7) === fri.slice(5, 7);
  const b = parseDate(fri).toLocaleDateString("en-CA", sameMonth ? { day: "numeric", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" });
  return `${a} - ${b}${opts.year ? `, ${monday.slice(0, 4)}` : ""}`;
}
