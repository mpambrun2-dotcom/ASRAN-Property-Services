import "server-only";
import { loadAll } from "./bookings";
import { sendHeadsUp, sendOnTheWay } from "./email";
import { addDays, todayInSask } from "./pricing";
import { saveLock } from "./store";

export function cronAuthorized(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const tokens = [process.env.CRON_SECRET, process.env.AUTOMATION_TOKEN].filter(Boolean);
  return tokens.some((t) => auth === `Bearer ${t}`);
}

/** Customers on a locked day, with whether their cut was moved there. */
async function lockedCustomers(date: string) {
  const { bookings, locks } = await loadAll();
  const lock = locks[date];
  if (!lock) return { lock: null, list: [] };
  const byCode = new Map(bookings.map((b) => [b.code, b]));
  const list = lock.keys
    .map((k) => {
      const [code, usualDate] = k.split(":");
      const b = byCode.get(code);
      return b && (b.status === "confirmed" || b.status === "pending") ? { b, moved: usualDate !== date } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  return { lock, list };
}

/** 6 PM: tell tomorrow's customers we're coming. */
export async function runEvening(now = new Date()) {
  const date = addDays(todayInSask(now), 1);
  const { lock, list } = await lockedCustomers(date);
  if (!lock) return { date, sent: 0, note: "Tomorrow isn't a work day or isn't locked yet." };
  if (lock.emailedAt) return { date, sent: 0, note: "Already sent." };
  let sent = 0;
  for (const { b, moved } of list) if (await sendHeadsUp(b, date, moved)) sent++;
  await saveLock({ ...lock, emailedAt: now.toISOString() });
  return { date, sent, homes: list.length };
}

/** 6 AM: lock tomorrow's route (happens in loadAll) and tell today's customers we're on the way. */
export async function runMorning(now = new Date()) {
  const date = todayInSask(now);
  const { lock, list } = await lockedCustomers(date);
  if (!lock) return { date, sent: 0, note: "No route today." };
  if (lock.morningAt) return { date, sent: 0, note: "Already sent." };
  let sent = 0;
  for (const { b } of list) if (await sendOnTheWay(b, date)) sent++;
  await saveLock({ ...lock, morningAt: now.toISOString() });
  return { date, sent, homes: list.length };
}
