import "server-only";
import type { Settings } from "./config";
import { sendDayChanged, sendDayConfirmed, sendDayFullToOwner, sendHeadsUp, sendOnTheWay } from "./email";
import { addDays, todayInSask } from "./pricing";
import { planWeek, weekStart, type DayLock, type DayPlan } from "./planner";
import { getBooking, getLocks, getSettings, listBookings, saveBooking, saveLock, withLock } from "./store";
import type { Booking } from "./types";

/*
 * Day actions (rules: the project's "ASRAN Booking and Routing Rules", sections 5, 6 and 8).
 * - Days stay open until Ray confirms them. A day with 20 paid homes alerts Ray once.
 * - Confirm: the day locks and its customers are emailed their day right away.
 * - A home that lands on TODAY when it's paid gets "we're coming today" right away;
 *   one that lands on tomorrow after 6 PM gets the heads-up right away. Both are pinned there.
 * - 6 PM: customers on tomorrow who haven't been told get the heads-up, and are pinned.
 * - Rain day: that day's homes slide to the next day, that day's to the one after, and so on.
 */

const keyWeek = (key: string) => key.split(":")[1];

async function context(now = new Date()) {
  const [settings, bookings, locks] = await Promise.all([getSettings(), listBookings(), getLocks()]);
  return { settings, bookings, locks, now };
}

function dayPlan(date: string, ctx: { settings: Settings; bookings: Booking[]; locks: Record<string, DayLock>; now: Date }): DayPlan | undefined {
  return planWeek(weekStart(date), ctx).find((p) => p.date === date);
}

/** Write the day each customer was told onto their booking (by week), with a history line. */
async function markTold(stops: { key: string; code: string }[], date: string, event: string, now: Date) {
  const out: Booking[] = [];
  for (const s of stops) {
    const b = await getBooking(s.code);
    if (!b) continue;
    const week = keyWeek(s.key);
    const cuts = b.cuts.map((c) => (c.date && weekStart(c.date) === week ? { ...c, serviceDate: date } : c));
    const next = { ...b, cuts, updatedAt: now.toISOString(), history: [...b.history, { at: now.toISOString(), event }] };
    await saveBooking(next);
    out.push(next);
  }
  return out;
}

async function pin(date: string, keys: string[], locks: Record<string, DayLock>, now: Date, extra: Partial<DayLock> = {}) {
  const cur = locks[date];
  const rec: DayLock = { ...cur, date, lockedAt: cur?.lockedAt ?? now.toISOString(), ...extra, keys: [...new Set([...(cur?.keys ?? []), ...keys])] };
  locks[date] = rec;
  await saveLock(rec);
  return rec;
}

/** Alert Ray (email + dashboard flag) about any day in these weeks that just reached 20 paid homes. */
export async function alertFullDays(weeks: string[], now = new Date()) {
  const ctx = await context(now);
  const alerted: string[] = [];
  for (const w of [...new Set(weeks)]) {
    for (const p of planWeek(w, ctx)) {
      if (!p.readyToConfirm || ctx.locks[p.date]?.fullNotifiedAt) continue;
      await sendDayFullToOwner(p.date, p.paidHomes);
      await pin(p.date, [], ctx.locks, now, { fullNotifiedAt: now.toISOString() });
      alerted.push(p.date);
    }
  }
  return alerted;
}

export class DayError extends Error {}

/** Ray presses Confirm: lock the day and email its customers their day. */
export async function confirmDay(date: string, now = new Date()) {
  return withLock(async () => {
    const ctx = await context(now);
    const p = dayPlan(date, ctx);
    if (!p) throw new DayError("That isn't a work day.");
    if (p.confirmed) throw new DayError("That day is already confirmed.");
    if (p.rain) throw new DayError("That's a rain day.");
    if (date < todayInSask(now)) throw new DayError("That day has already gone by.");
    const paid = p.stops.filter((s) => s.paid);
    await pin(date, paid.map((s) => s.key), ctx.locks, now, { confirmed: true, lockedAt: now.toISOString() });
    const told = await markTold(paid, date, `Ray confirmed the route: cut day is ${date}.`, now);
    let sent = 0;
    for (const b of told) if (await sendDayConfirmed(b, date)) sent++;
    return { date, homes: paid.length, unpaidLeftOff: p.stops.length - paid.length, emailed: sent };
  });
}

/** Undo a confirm (the day opens again; customers keep the email they got). */
export async function unconfirmDay(date: string, now = new Date()) {
  return withLock(async () => {
    const locks = await getLocks();
    const cur = locks[date];
    if (!cur?.confirmed) throw new DayError("That day isn't confirmed.");
    await saveLock({ ...cur, confirmed: false, lockedAt: now.toISOString() });
    return { date };
  });
}

/** After a booking is paid: same-day / late-evening customers are told right away; full days alert Ray. */
export async function afterPayment(code: string, now = new Date()) {
  const ctx = await context(now);
  const b = ctx.bookings.find((x) => x.code === code);
  if (!b) return;
  const today = todayInSask(now);
  const tomorrow = addDays(today, 1);
  const eveningPassed = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Regina", hour: "numeric", hourCycle: "h23" }).format(now)) >= 18;
  const weeks = [...new Set(b.cuts.filter((c) => c.date).map((c) => weekStart(c.date)))];
  for (const w of weeks) {
    for (const p of planWeek(w, ctx)) {
      const mine = p.stops.filter((s) => s.code === code);
      if (!mine.length) continue;
      if (p.date === today) {
        await pin(today, mine.map((s) => s.key), ctx.locks, now);
        const [told] = await markTold(mine, today, "Added to today's route.", now);
        if (told) await sendOnTheWay(told, today);
      } else if (p.date === tomorrow && eveningPassed) {
        await pin(tomorrow, mine.map((s) => s.key), ctx.locks, now);
        const [told] = await markTold(mine, tomorrow, "Added to tomorrow's route after 6 PM.", now);
        if (told) await sendHeadsUp(told, tomorrow, false);
      }
    }
  }
  await alertFullDays(weeks, now);
}

/** 6 PM: tell tomorrow's customers who haven't heard yet (unconfirmed days), and pin them there. */
export async function eveningHeadsUp(now = new Date()) {
  const ctx = await context(now);
  const tomorrow = addDays(todayInSask(now), 1);
  const p = dayPlan(tomorrow, ctx);
  if (!p || p.rain || !p.stops.length) return { date: tomorrow, sent: 0 };
  const byCode = new Map(ctx.bookings.map((b) => [b.code, b]));
  const fresh = p.stops.filter((s) => {
    if (!s.paid) return false;
    const b = byCode.get(s.code);
    return !b?.cuts.some((c) => c.date && weekStart(c.date) === keyWeek(s.key) && c.serviceDate === tomorrow);
  });
  if (!fresh.length) return { date: tomorrow, sent: 0 };
  await pin(tomorrow, fresh.map((s) => s.key), ctx.locks, now, { emailedAt: now.toISOString() });
  const told = await markTold(fresh, tomorrow, "Heads-up sent: cut is tomorrow.", now);
  let sent = 0;
  for (const b of told) if (await sendHeadsUp(b, tomorrow, false)) sent++;
  return { date: tomorrow, sent };
}

/** Morning: "we're on our way today" to everyone on today's route who hasn't had today's email. */
export async function morningOnTheWay(now = new Date()) {
  const ctx = await context(now);
  const today = todayInSask(now);
  const p = dayPlan(today, ctx);
  if (!p || p.rain) return { date: today, sent: 0 };
  const rec = ctx.locks[today];
  if (rec?.morningAt) return { date: today, sent: 0, note: "Already sent." };
  const paid = p.stops.filter((s) => s.paid);
  await pin(today, paid.map((s) => s.key), ctx.locks, now, { morningAt: now.toISOString() });
  const told = await markTold(paid, today, "On-our-way email sent.", now);
  let sent = 0;
  for (const b of told) if (await sendOnTheWay(b, today)) sent++;
  return { date: today, sent };
}

/** Rain day: nobody is cut on `date`; each day's homes slide to the next day until a day has nobody to pass on. */
export async function rainDay(date: string, now = new Date()) {
  return withLock(async () => {
    const ctx = await context(now);
    const start = dayPlan(date, ctx);
    if (!start) throw new DayError("That isn't a work day.");
    if (start.rain) throw new DayError("That's already a rain day.");
    if (date < todayInSask(now)) throw new DayError("That day has already gone by.");
    // Snapshot each day's homes before moving anything.
    const snapshot = new Map<string, DayPlan>();
    for (let i = 0; i <= 15; i++) {
      const d = addDays(date, i);
      if (!snapshot.has(d)) for (const p of planWeek(weekStart(d), ctx)) snapshot.set(p.date, p);
    }
    let carry = start.stops;
    const moves: { key: string; code: string; from: string; to: string }[] = [];
    const newLocks: DayLock[] = [{ date, lockedAt: now.toISOString(), keys: [], rain: true }];
    let from = date;
    for (let i = 1; i <= 15 && carry.length; i++) {
      const d = addDays(date, i);
      const here = snapshot.get(d);
      if (!here || here.rain) continue; // blackout or another rain day: skip over it
      for (const s of carry) moves.push({ key: s.key, code: s.code, from, to: d });
      newLocks.push({ ...(ctx.locks[d] ?? {}), date: d, lockedAt: now.toISOString(), keys: carry.map((s) => s.key), confirmed: here.confirmed || ctx.locks[date]?.confirmed });
      carry = here.stops;
      from = d;
    }
    for (const rec of newLocks) await saveLock(rec);
    // Tell everyone who had been told a day.
    const byCode = new Map(ctx.bookings.map((b) => [b.code, b]));
    let emailed = 0;
    for (const m of moves) {
      const b = byCode.get(m.code);
      if (!b) continue;
      const wasTold = b.cuts.some((c) => c.date && weekStart(c.date) === keyWeek(m.key) && c.serviceDate);
      if (!wasTold) continue; // not told a day yet: they'll hear when their new day is confirmed
      const [updated] = await markTold([m], m.to, `Rain day on ${date}: moved from ${m.from} to ${m.to}.`, now);
      if (updated && (await sendDayChanged(updated, m.from, m.to))) emailed++;
    }
    return { date, moved: moves.length, emailed, lastDay: from };
  });
}
