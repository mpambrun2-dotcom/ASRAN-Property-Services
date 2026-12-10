import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { loadAll } from "@/lib/bookings";
import { planWeek, weekStart } from "@/lib/planner";
import { todayInSask } from "@/lib/pricing";

export const dynamic = "force-dynamic";

/** The week's plan: ?week=YYYY-MM-DD (any day in the week). */
export async function GET(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { settings, bookings, locks } = await loadAll();
  const asked = new URL(request.url).searchParams.get("week");
  const today = todayInSask();
  const start = weekStart(asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today < settings.calendarStart ? settings.calendarStart : today);
  const days = planWeek(start, { settings, bookings, locks });
  return NextResponse.json({
    week: start,
    today,
    days,
    settings: { minutesPerHome: settings.minutesPerHome, maxDayMinutes: settings.maxDayMinutes, dailyCapacity: settings.dailyCapacity, homeBase: settings.homeBase },
  });
}
