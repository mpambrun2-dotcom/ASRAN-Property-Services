import "server-only";
import { loadAll } from "./bookings";
import { sendOnTheWay } from "./email";
import { todayInSask } from "./pricing";
import { refreshAlerts } from "./schedule";
import { saveLock } from "./store";

export function cronAuthorized(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const tokens = [process.env.CRON_SECRET, process.env.AUTOMATION_TOKEN].filter(Boolean);
  return tokens.some((t) => auth === `Bearer ${t}`);
}

/** 6 PM: remind the owner about tomorrow if it has paid homes but isn't confirmed yet. (Customers are emailed when the owner confirms.) */
export async function runEvening(now = new Date()) {
  return refreshAlerts(now);
}

/** 6 AM: tell today's confirmed customers we're on the way, and check alerts. */
export async function runMorning(now = new Date()) {
  const date = todayInSask(now);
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
