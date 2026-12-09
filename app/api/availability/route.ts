import { NextResponse } from "next/server";
import { firstCutsUsed, loadAll, publicAvailability } from "@/lib/bookings";
import { normalizeHouseNumber } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { settings, bookings, locks } = await loadAll();
  const house = normalizeHouseNumber(new URL(request.url).searchParams.get("house") || "");
  const data = publicAvailability(settings, bookings, locks);
  const firstCutsLeft = house ? Math.max(0, settings.prices.prebookResidentialFirstCount - firstCutsUsed(bookings, house)) : null;
  return NextResponse.json({ ...data, firstCutsLeft }, { headers: { "Cache-Control": "no-store" } });
}
