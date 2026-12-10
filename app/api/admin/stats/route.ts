import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { addDays, todayInSask } from "@/lib/pricing";
import { readStats } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Last 30 days of website stats, oldest first. */
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const today = todayInSask();
  const dates = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29));
  const [month, week] = await Promise.all([readStats(dates), readStats(dates.slice(-7))]);
  return NextResponse.json({ days: month.days, visitors30: month.uniqueVisitors, visitors7: week.uniqueVisitors });
}
