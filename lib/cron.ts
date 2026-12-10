import "server-only";
import { loadAll } from "./bookings";
import { sendOnTheWay, sendReviewRequest } from "./email";
import { addDays, todayInSask } from "./pricing";
import { planWeek, weekStart } from "./planner";
import { confirmDay, refreshAlerts } from "./schedule";
import { saveBooking, saveLock, withLock } from "./store";
import type { Booking } from "./types";

export function cronAuthorized(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const tokens = [process.env.CRON_SECRET, process.env.AUTOMATION_TOKEN].filter(Boolean);
  return tokens.some((t) => auth === `Bearer ${t}`);
}

/**
 * Confirm a day that has paid homes but wasn't confirmed by the owner (a partly-full day), so its customers are
 * emailed automatically. After this, new paid homes that week join it (until 20) and are emailed right away.
 */
async function autoConfirm(date: string, now: Date) {
  const { settings, bookings, locks } = await loadAll();
  if (locks[date]) return null;
  const plan = planWeek(weekStart(date), { settings, bookings, locks }, { today: todayInSask(now), allowOverflow: true });
  const day = plan.days.find((d) => d.date === date);
  if (!day || !day.homes) return null;
  return confirmDay(date, now);
}

/** After a day's work: ask each customer cut today (not marked "couldn't cut") how we did. Once per cut. */
async function askForReviews(today: string, now: Date) {
  const toAsk = await withLock(async () => {
    const { bookings, locks } = await loadAll();
    const lock = locks[today];
    if (!lock || lock.rain) return [] as { b: Booking; date: string }[];
    const keys = new Set(lock.keys);
    const out: { b: Booking; date: string }[] = [];
    for (const b of bookings) {
      if (b.status !== "confirmed") continue;
      let changed = false;
      const cuts = b.cuts.map((c) => {
        if (!keys.has(`${b.code}:${c.date}`) || c.reviewAskedAt || c.status === "missed" || c.status === "skipped") return c;
        changed = true;
        return { ...c, reviewAskedAt: now.toISOString() };
      });
      if (!changed) continue;
      const u = { ...b, cuts, history: [...b.history, { at: now.toISOString(), event: `"How did we do?" email sent for ${today}.` }] };
      await saveBooking(u);
      out.push({ b: u, date: today });
    }
    return out;
  });
  let sent = 0;
  for (const t of toAsk) if (await sendReviewRequest(t.b, t.date)) sent++;
  return sent;
}

/** 6 PM: ask today's customers for a review; confirm tomorrow automatically if the owner hasn't, and email its customers. */
export async function runEvening(now = new Date()) {
  const today = todayInSask(now);
  const reviewsAsked = await askForReviews(today, now).catch((e) => (console.error("[reviews]", e), 0));
  const date = addDays(today, 1);
  const confirmed = await autoConfirm(date, now).catch((e) => ({ error: String(e) }));
  const alerts = await refreshAlerts(now);
  return { date, confirmed, reviewsAsked, alerts };
}

/** 6 AM: tell today's confirmed customers we're on the way, and check alerts. */
export async function runMorning(now = new Date()) {
  const date = todayInSask(now);
  // Safety net: if today somehow wasn't confirmed last night, confirm it now so customers are told.
  await autoConfirm(date, now).catch((e) => console.error("[auto-confirm]", e));
  const { bookings, locks } = await loadAll();
  const lock = locks[date];
  let sent = 0;
  let note = "";
  if (!lock) note = "No confirmed route today.";
  else if (lock.morningAt) note = "Already sent.";
  else {
    const byCode = new Map(bookings.map((b) => [b.code, b]));
    for (const k of lock.keys) {
      const b = byCode.get(k.split(":")[0]);
      if (b && b.status === "confirmed" && (await sendOnTheWay(b, date))) sent++;
    }
    await saveLock({ ...lock, morningAt: now.toISOString() });
  }
  const alerts = await refreshAlerts(now);
  return { date, sent, note, alerts };
}
