import { NextResponse } from "next/server";
import { loadAll, publicAvailability } from "@/lib/bookings";

export const dynamic = "force-dynamic";

export async function GET() {
  const { settings, bookings, locks } = await loadAll();
  return NextResponse.json(publicAvailability(settings, bookings, locks, { weeks: true }), { headers: { "Cache-Control": "no-store" } });
}
