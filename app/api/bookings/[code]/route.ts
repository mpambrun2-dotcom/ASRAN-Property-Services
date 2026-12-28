import { NextResponse } from "next/server";
import { BookingError, loadAll, publicAvailability, refreshExpired, scheduleCredit, toPublic } from "@/lib/bookings";
import { sendWeekBooked } from "@/lib/email";
import { fillConfirmedDays, refreshAlerts } from "@/lib/schedule";
import { getBooking, getSettings } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const found = await getBooking(code.toUpperCase());
  if (!found) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  const [booking] = await refreshExpired([found]);
  const settings = await getSettings();
  const pub = toPublic(booking, settings);
  // Weeks the customer can put a prepaid cut into.
  let weeks: { week: string; label: string; spots: number }[] = [];
  if (pub.canSchedule && new URL(request.url).searchParams.get("weeks") === "1") {
    const all = await loadAll();
    weeks = publicAvailability(all.settings, all.bookings, all.locks, {
      home: booking.lat != null && booking.lng != null ? { zoneId: booking.zoneId, lat: booking.lat, lng: booking.lng, large: booking.yard === "large" } : undefined,
    }).weeks;
  }
  return NextResponse.json({ booking: pub, weeks }, { headers: { "Cache-Control": "no-store" } });
}

/** Customer books one of their prepaid cuts into a week: { action: "schedule", week }. */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const body = (await request.json().catch(() => ({}))) as { action?: string; week?: string };
  if (body.action !== "schedule" || !body.week) return NextResponse.json({ error: "Please choose a week." }, { status: 400 });
  try {
    const b = await scheduleCredit(code.toUpperCase(), body.week, "customer");
    await sendWeekBooked(b, body.week);
    await fillConfirmedDays(b.code).catch((e) => console.error("[fill]", e));
    await refreshAlerts().catch((e) => console.error("[alerts]", e));
    return NextResponse.json({ booking: toPublic(b, await getSettings()) });
  } catch (err) {
    if (err instanceof BookingError) return NextResponse.json({ error: err.message, field: err.field }, { status: 422 });
    throw err;
  }
}
