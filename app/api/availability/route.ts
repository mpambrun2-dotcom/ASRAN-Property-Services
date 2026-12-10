import { NextResponse } from "next/server";
import { loadAll, publicAvailability } from "@/lib/bookings";
import { ACTIVE } from "@/lib/season";
import { normalizeHouseNumber } from "@/lib/pricing";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { settings, bookings, locks } = await loadAll();
  const house = normalizeHouseNumber(new URL(request.url).searchParams.get("house") || "");
  const data = publicAvailability(settings, bookings, locks);
  const alreadyPrebooked = house ? bookings.some((b) => ACTIVE.includes(b.status) && b.houseNumber === house && b.kind === "prebook") : false;
  return NextResponse.json({ ...data, alreadyPrebooked }, { headers: { "Cache-Control": "no-store" } });
}
