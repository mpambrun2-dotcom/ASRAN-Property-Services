import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { loadAll } from "@/lib/bookings";
import { firstWeek, planWeek, weekStart } from "@/lib/planner";
import { todayInSask } from "@/lib/pricing";
import { confirmDay, rainDay, ScheduleError } from "@/lib/schedule";

export const dynamic = "force-dynamic";

/** The week's plan: ?week=YYYY-MM-DD (any day in the week). */
export async function GET(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { settings, bookings, locks } = await loadAll();
  const asked = new URL(request.url).searchParams.get("week");
  const today = todayInSask();
  const start = weekStart(asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today < settings.calendarStart ? firstWeek(settings) : today);
  const plan = planWeek(start, { settings, bookings, locks }, { today, allowOverflow: true });
  const pending = bookings.filter((b) => b.status === "pending" && b.cuts.some((c) => weekStart(c.date) === start)).length;
  return NextResponse.json({
    week: start,
    today,
    days: plan.days,
    unplaced: plan.unplaced,
    pending,
    movedFrom: Object.fromEntries(Object.values(locks).filter((l) => l.movedFrom).map((l) => [l.date, l.movedFrom])),
    settings: { minutesPerHome: settings.minutesPerHome, maxDayMinutes: settings.maxDayMinutes, dailyCapacity: settings.dailyCapacity, homeBase: settings.homeBase },
  });
}

/** Owner actions on a day: { action: "confirm" | "rain", date }. */
export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { action?: string; date?: string };
  if (!body.date || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) return NextResponse.json({ error: "Missing date." }, { status: 400 });
  try {
    if (body.action === "confirm") return NextResponse.json(await confirmDay(body.date));
    if (body.action === "rain") return NextResponse.json(await rainDay(body.date));
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    if (err instanceof ScheduleError) return NextResponse.json({ error: err.message }, { status: 409 });
    throw err;
  }
}
