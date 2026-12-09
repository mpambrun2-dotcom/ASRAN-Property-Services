import { NextResponse } from "next/server";
import { refreshExpired, toPublic } from "@/lib/bookings";
import { getBooking, getSettings } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const found = await getBooking(code.toUpperCase());
  if (!found) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  const [booking] = await refreshExpired([found]);
  return NextResponse.json({ booking: toPublic(booking, await getSettings()) }, { headers: { "Cache-Control": "no-store" } });
}
