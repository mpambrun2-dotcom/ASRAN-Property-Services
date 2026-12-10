import "server-only";
import type { Settings } from "./config";
import { addDays, todayInSask } from "./pricing";
import { isLockDue, planWeek, weekDates, weekStart, type DayLock, type PlanContext } from "./planner";
import { saveBooking, saveLock } from "./store";
import type { Booking } from "./types";

/**
 * Lock any day whose lock time (6 AM the day before) has passed.
 * Locking freezes that day's list of homes and writes the service date onto each booked cut.
 * Runs lazily whenever bookings load, and from the daily scheduled job.
 */
export async function ensureLocks(settings: Settings, bookings: Booking[], locks: Record<string, DayLock>, now = new Date()) {
  const today = todayInSask(now);
  // today and tomorrow, plus any earlier day this past week that never got locked (no traffic that morning)
  const due = [-6, -5, -4, -3, -2, -1, 0, 1].map((n) => addDays(today, n)).filter(
    (d) => !locks[d] && isLockDue(d, settings, now) && weekDates(weekStart(d), settings).includes(d),
  );
  if (!due.length) return { locks, bookings, lockedNow: [] as string[] };

  const ctx: PlanContext = { settings, bookings, locks, now };
  const nextLocks = { ...locks };
  const byCode = new Map(bookings.map((b) => [b.code, b]));
  const changed = new Set<string>();
  for (const d of due) {
    const day = planWeek(weekStart(d), { ...ctx, locks: nextLocks }).find((p) => p.date === d);
    if (!day) continue;
    const lock: DayLock = { date: d, lockedAt: now.toISOString(), keys: day.stops.map((s) => s.key), emailedAt: null, morningAt: null };
    nextLocks[d] = lock;
    await saveLock(lock);
    for (const s of day.stops) {
      const b = byCode.get(s.code);
      if (!b) continue;
      const cuts = b.cuts.map((c) => (c.date === s.usualDate ? { ...c, serviceDate: d } : c));
      const moved = s.usualDate !== d;
      byCode.set(b.code, {
        ...b,
        cuts,
        history: [...b.history, { at: now.toISOString(), event: `Route locked: cut for the week of ${s.usualDate} is on ${d}${moved ? " (moved to balance the week)" : ""}.` }],
      });
      changed.add(b.code);
    }
  }
  for (const code of changed) await saveBooking(byCode.get(code)!);
  return { locks: nextLocks, bookings: bookings.map((b) => byCode.get(b.code) ?? b), lockedNow: due };
}
