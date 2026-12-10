import "server-only";
import { loadAll } from "./bookings";
import { sendOnTheWay } from "./email";
import { addDays, todayInSask } from "./pricing";
import { planWeek, weekStart } from "./planner";
import { confirmDay, refreshAlerts } from "./schedule";
import { saveLock } from "./store";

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

/** 6 PM: tomorrow's route is confirmed automatically if the owner hasn't confirmed it, and its customers are emailed. */
export async function runEvening(now = new Date()) {
  const date = addDays(todayInSask(now), 1);
  const confirmed = await autoConfirm(date, now).catch((e) => ({ error: String(e) }));
  const alerts = await refreshAlerts(now);
  return { date, confirmed, alerts };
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
