import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import type { Settings } from "@/lib/config";
import { getSettings, mergeSettings, saveSettings } from "@/lib/store";
import { sanitizeZones } from "@/lib/zones";

const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  return NextResponse.json({ settings: await getSettings() });
}

export async function PUT(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Partial<Settings> | null;
  if (!body) return NextResponse.json({ error: "Invalid settings." }, { status: 400 });
  const current = await getSettings();
  const next = mergeSettings({ ...current, ...body });
  // Opening the regular season has side effects, so it only happens through /api/admin/season.
  next.regularOpen = current.regularOpen;
  next.regularOpenedAt = current.regularOpenedAt;
  if (next.openingDay !== null && !isDate(next.openingDay)) return NextResponse.json({ error: "Opening day must be a date." }, { status: 422 });
  if (!isDate(next.calendarStart) || !isDate(next.calendarEnd) || next.calendarStart > next.calendarEnd)
    return NextResponse.json({ error: "Check the calendar start and end dates." }, { status: 422 });
  if (!/^\d{2}:\d{2}$/.test(next.openingTime)) return NextResponse.json({ error: "Opening time must look like 07:00." }, { status: 422 });
  for (const n of [next.dailyCapacity, next.homeCap, next.holdHours, next.maxCutsPerBooking, next.minutesPerHome, next.maxDayMinutes])
    if (!Number.isFinite(n) || n < 1) return NextResponse.json({ error: "Numbers must be 1 or more." }, { status: 422 });
  if (body.zones !== undefined) {
    const zones = sanitizeZones(body.zones);
    if (!zones || zones.length === 0) return NextResponse.json({ error: "Each zone needs a name and at least 3 corners." }, { status: 422 });
    next.zones = zones;
  }
  next.blackoutDates = (next.blackoutDates || []).filter(isDate);
  next.operatingDays = (next.operatingDays || []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  await saveSettings(next);
  return NextResponse.json({ settings: next });
}
