import { NextResponse } from "next/server";
import { BookingError, loadAll, scheduleCredit, toPublic } from "@/lib/bookings";
import { openWeeks, weekLabel } from "@/lib/season";

export const dynamic = "force-dynamic";

/** Weeks this booking's prepaid cuts can go into. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { settings, bookings } = await loadAll();
  const b = bookings.find((x) => x.code === code.toUpperCase());
  if (!b) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  const purpose = b.kind === "prebook" ? "credit-prebook" : "credit";
  const taken = new Set(b.cuts.filter((c) => c.date).map((c) => c.date));
  const weeks = openWeeks(settings, bookings, purpose).filter((w) => !taken.has(w)).map((w) => ({ monday: w, label: weekLabel(w) }));
  return NextResponse.json({ weeks });
}

/** Book a prepaid cut into a week: {cutIndex, week}. */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const body = (await request.json().catch(() => ({}))) as { cutIndex?: number; week?: string };
  if (typeof body.cutIndex !== "number" || !body.week) return NextResponse.json({ error: "Pick a week." }, { status: 400 });
  try {
    const b = await scheduleCredit(code.toUpperCase(), body.cutIndex, body.week);
    const { settings } = await loadAll();
    return NextResponse.json({ booking: toPublic(b, settings) });
  } catch (err) {
    if (err instanceof BookingError) return NextResponse.json({ error: err.message }, { status: 409 });
    throw err;
  }
}
