import "server-only";
import { loadAll } from "./bookings";
import { sendDayConfirmed, sendRainMoved } from "./email";
import { addDays, prettyDate, todayInSask, weekLabel } from "./pricing";
import { fmtHours, LARGE_YARD_SPOTS, metres, planWeek, weekStart, zoneCentre, type DayLock, type PlanContext } from "./planner";
import { sendPush } from "./push";
import { addAlertIfNew, deleteLock, listAlerts, saveAlert, saveBooking, saveLock, withLock, type Alert } from "./store";
import type { Booking } from "./types";

export class ScheduleError extends Error {}

const longDay = (d: string) => prettyDate(d, { weekday: "long", month: "long" });

/**
 * A day is confirmed (by the owner, or automatically at 6 PM the evening before if it never filled): the planned homes for that day are locked, their cut day is saved on the booking,
 * and each customer is emailed their day. Nothing is emailed to customers before this.
 */
export async function confirmDay(date: string, now = new Date()) {
  const result = await withLock(async () => {
    const { settings, bookings, locks } = await loadAll();
    if (locks[date]?.rain) throw new ScheduleError(`${longDay(date)} was rained out. Its homes moved to the next day.`);
    if (locks[date]) throw new ScheduleError(`${longDay(date)} is already confirmed.`);
    const today = todayInSask(now);
    if (date < today) throw new ScheduleError("That day has already passed.");
    const plan = planWeek(weekStart(date), { settings, bookings, locks }, { today, allowOverflow: true });
    const day = plan.days.find((d) => d.date === date);
    if (!day || !day.stops.length) throw new ScheduleError(`There are no paid homes planned for ${longDay(date)}.`);
    const lock: DayLock = { date, lockedAt: now.toISOString(), keys: day.stops.map((s) => s.key), emailedAt: now.toISOString(), morningAt: null, movedFrom: null };
    await saveLock(lock);
    const byCode = new Map(bookings.map((b) => [b.code, b]));
    const touched: { b: Booking; date: string }[] = [];
    for (const s of day.stops) {
      const b = byCode.get(s.code);
      if (!b) continue;
      const updated: Booking = {
        ...b,
        cuts: b.cuts.map((c) => (`${b.code}:${c.date}` === s.key ? { ...c, serviceDate: date } : c)),
        updatedAt: now.toISOString(),
        history: [...b.history, { at: now.toISOString(), event: `Owner confirmed the route: cut for the week of ${weekLabel(s.usualDate)} is on ${longDay(date)}. Customer emailed.` }],
      };
      byCode.set(b.code, updated);
      await saveBooking(updated);
      touched.push({ b: updated, date });
    }
    return { lock, touched, homes: day.stops.length, minutes: day.totalMinutes };
  });
  let emailed = 0;
  for (const t of result.touched) if (await sendDayConfirmed(t.b, t.date)) emailed++;
  await resolveAlertsFor(date, now);
  await refreshAlerts(now);
  return { date, homes: result.homes, emailed, minutes: result.minutes };
}

/**
 * Rain day: the confirmed route on `date` and every confirmed day right after it slide over one day
 * (Tue -> Wed, Wed -> Thu, ...), weekends included, until the first day that isn't confirmed.
 * Cuts already marked done stay where they were. Each moved customer is emailed their new day.
 */
export async function rainDay(date: string, now = new Date()) {
  const result = await withLock(async () => {
    const { bookings, locks } = await loadAll();
    if (!locks[date] || locks[date].rain) throw new ScheduleError(`${longDay(date)} isn't confirmed, so there's nothing to move. Unconfirmed days re-plan by themselves.`);
    if (date < todayInSask(now)) throw new ScheduleError("That day has already passed.");
    const chain: DayLock[] = [];
    for (let d = date; locks[d] && !locks[d].rain; d = addDays(d, 1)) chain.push(locks[d]);
    const byCode = new Map(bookings.map((b) => [b.code, b]));
    const doneKeys = new Set(bookings.flatMap((b) => b.cuts.filter((c) => c.status === "done").map((c) => `${b.code}:${c.date}`)));
    const moves: { key: string; to: string }[] = [];
    // Work out the new state of every affected day first, then save it.
    const next = new Map<string, DayLock | null>();
    for (const l of chain) next.set(l.date, null);
    for (const l of chain) {
      const to = addDays(l.date, 1);
      const moving = l.keys.filter((k) => !doneKeys.has(k));
      const staying = l.keys.filter((k) => doneKeys.has(k));
      if (staying.length) {
        const cur = next.get(l.date);
        next.set(l.date, { ...l, keys: [...staying, ...(cur?.keys ?? [])] });
      }
      const cur = next.get(to);
      next.set(to, { date: to, lockedAt: l.lockedAt, keys: [...(cur?.keys ?? []), ...moving], emailedAt: now.toISOString(), morningAt: null, movedFrom: l.date });
      for (const k of moving) moves.push({ key: k, to });
    }
    // The rained-out day stays closed so nothing new gets planned onto it.
    if (!next.get(date)) next.set(date, { date, lockedAt: now.toISOString(), keys: [], emailedAt: null, morningAt: null, movedFrom: null, rain: true });
    for (const [d, l] of next) {
      if (l && (l.keys.length || l.rain)) await saveLock(l);
      else await deleteLock(d);
    }
    const touched: { b: Booking; to: string }[] = [];
    for (const m of moves) {
      const code = m.key.split(":")[0];
      const b = byCode.get(code);
      if (!b) continue;
      const updated: Booking = {
        ...b,
        cuts: b.cuts.map((c) => (`${b.code}:${c.date}` === m.key ? { ...c, serviceDate: m.to } : c)),
        updatedAt: now.toISOString(),
        history: [...b.history, { at: now.toISOString(), event: `Rain day: cut moved to ${longDay(m.to)}. Customer emailed.` }],
      };
      byCode.set(code, updated);
      await saveBooking(updated);
      if (b.status === "confirmed") touched.push({ b: updated, to: m.to });
    }
    return { days: chain.map((l) => l.date), moved: touched };
  });
  let emailed = 0;
  for (const t of result.moved) if (await sendRainMoved(t.b, t.to)) emailed++;
  await refreshAlerts(now);
  return { days: result.days, moved: result.moved.length, emailed };
}

async function resolveAlertsFor(date: string, now: Date) {
  const all = await listAlerts();
  for (const a of Object.values(all)) if (!a.resolvedAt && a.date === date && (a.kind === "full" || a.kind === "due")) await saveAlert({ ...a, resolvedAt: now.toISOString() });
}

/**
 * Look at the coming weeks and alert the owner (dashboard + phone) when:
 *  - a day is fully booked and waiting for confirmation,
 *  - today or tomorrow has paid homes but isn't confirmed,
 *  - paid homes don't fit the week even with Saturday and Sunday.
 * Alerts clear themselves when the day is confirmed or no longer applies.
 */
export async function refreshAlerts(now = new Date()) {
  const { settings, bookings, locks } = await loadAll();
  const ctx: PlanContext = { settings, bookings, locks };
  const today = todayInSask(now);
  const tomorrow = addDays(today, 1);
  const thisWeek = weekStart(today);
  const weeks = new Set<string>();
  for (const b of bookings) if (b.status === "confirmed") for (const c of b.cuts) if (weekStart(c.date) >= thisWeek) weeks.add(weekStart(c.date));

  const wanted = new Map<string, Alert>();
  const make = (id: string, kind: Alert["kind"], date: string | null, title: string, body: string) =>
    wanted.set(id, { id, at: now.toISOString(), kind, date, title, body, resolvedAt: null });

  for (const ws of [...weeks].sort()) {
    const plan = planWeek(ws, ctx, { today, allowOverflow: true });
    for (const d of plan.days) {
      if (d.locked || d.closed || !d.homes) continue;
      const what = `${d.homes} homes (${d.spots} of ${settings.dailyCapacity} spots), about ${fmtHours(d.totalMinutes)}`;
      if (d.full) make(`full:${d.date}`, "full", d.date, `${longDay(d.date)} is fully booked`, `${what}. Check the route and tap Confirm to lock it and email these customers.`);
      else if (d.date === today || d.date === tomorrow)
        make(
          `due:${d.date}`,
          "due",
          d.date,
          `${d.date === today ? "Today" : "Tomorrow"} (${longDay(d.date)}) isn't full`,
          `${what} planned. ${d.date === today ? "It will be confirmed and emailed automatically now." : "Its customers are emailed automatically at 6 PM, or tap Confirm to send it sooner."} New paid homes join it until it has 20.`,
        );
      if (d.kind === "overflow" && !d.full && d.date !== today && d.date !== tomorrow)
        make(`weekend:${d.date}`, "info", d.date, `${longDay(d.date)} is being used for overflow`, `${what} didn't fit the weekdays of the week of ${weekLabel(ws)}.`);
    }
    if (plan.unplaced.length)
      make(
        `overflow:${ws}:${plan.unplaced.length}`,
        "overflow",
        ws,
        `${plan.unplaced.length} paid home(s) don't fit the week of ${weekLabel(ws)}`,
        `Even with Saturday and Sunday. Houses: ${plan.unplaced.map((s) => `#${s.houseNumber}`).join(", ")}. Contact them to move their cut.`,
      );
  }

  const existing = await listAlerts();
  // Clear alerts that no longer apply.
  for (const a of Object.values(existing)) {
    if (a.resolvedAt) continue;
    if (!wanted.has(a.id)) await saveAlert({ ...a, resolvedAt: now.toISOString() });
  }
  // New alerts go to the phone too. (A cleared alert that comes back is a new alert.)
  let pushed = 0;
  for (const a of wanted.values()) {
    const old = existing[a.id];
    if (old && !old.resolvedAt) {
      // Still open: keep it, but update the numbers without another phone notification.
      if (old.body !== a.body || old.title !== a.title) await saveAlert({ ...old, title: a.title, body: a.body });
      continue;
    }
    if (old?.resolvedAt) {
      if (a.kind === "info") continue; // dismissed by the owner
      if (a.kind === "full" && locks[a.date ?? ""]) continue;
      await saveAlert(a);
    } else if (!(await addAlertIfNew(a))) continue;
    pushed += await sendPush(a.kind === "full" || a.kind === "due" ? `⚠️ ${a.title}` : a.title, a.body);
  }
  return { alerts: wanted.size, pushed };
}

/**
 * A confirmed day that isn't full (under 20 homes) keeps filling: when a home is paid for (or a prepaid cut is
 * booked) in that week, it's added to the closest confirmed day that still has room, today included, and the
 * customer is emailed their day right away. Returns the dates it was added to.
 */
export async function fillConfirmedDays(code: string, now = new Date()) {
  const added = await withLock(async () => {
    const { settings, bookings, locks } = await loadAll();
    const b = bookings.find((x) => x.code === code);
    if (!b || b.status !== "confirmed") return [] as string[];
    const today = todayInSask(now);
    const byCode = new Map(bookings.map((x) => [x.code, x]));
    const zone = settings.zones.find((z) => z.id === b.zoneId);
    const home: [number, number] = [b.lat ?? (zone ? zoneCentre(zone)[0] : 53.7), b.lng ?? (zone ? zoneCentre(zone)[1] : -109.95)];
    const lockedKeys = new Set(Object.values(locks).flatMap((l) => l.keys));
    const where = (key: string): [number, number] | null => {
      const o = byCode.get(key.split(":")[0]);
      return o && o.lat != null && o.lng != null ? [o.lat, o.lng] : null;
    };
    const dates: string[] = [];
    let cuts = b.cuts;
    for (const c of b.cuts) {
      const key = `${b.code}:${c.date}`;
      if (c.serviceDate || c.status === "done" || c.status === "skipped" || lockedKeys.has(key)) continue;
      const ws = weekStart(c.date);
      const weight = b.yard === "large" ? LARGE_YARD_SPOTS : 1;
      const used = (l: DayLock) =>
        l.keys.reduce((n, k) => {
          const o = byCode.get(k.split(":")[0]);
          return o?.status === "confirmed" ? n + (o.yard === "large" ? LARGE_YARD_SPOTS : 1) : n;
        }, 0);
      const open = Object.values(locks).filter((l) => !l.rain && l.date >= today && weekStart(l.date) === ws && used(l) + weight <= settings.dailyCapacity);
      if (!open.length) continue;
      const dist = (l: DayLock) => Math.min(...l.keys.map(where).filter((p): p is [number, number] => !!p).map((p) => metres(p, home)), Infinity);
      const best = open.sort((x, y) => dist(x) - dist(y) || x.date.localeCompare(y.date))[0];
      const lock: DayLock = { ...best, keys: [...best.keys, key] };
      locks[best.date] = lock;
      await saveLock(lock);
      cuts = cuts.map((x) => (x.date === c.date ? { ...x, serviceDate: best.date } : x));
      dates.push(best.date);
    }
    if (dates.length) {
      const updated: Booking = {
        ...b,
        cuts,
        updatedAt: now.toISOString(),
        history: [...b.history, ...dates.map((d) => ({ at: now.toISOString(), event: `Added to the confirmed route on ${longDay(d)} (day had room). Customer emailed.` }))],
      };
      await saveBooking(updated);
      return dates.map((d) => ({ b: updated, d }));
    }
    return [];
  });
  for (const a of added as { b: Booking; d: string }[]) await sendDayConfirmed(a.b, a.d);
  return (added as { b: Booking; d: string }[]).map((a) => a.d);
}
