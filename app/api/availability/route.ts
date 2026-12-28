import { NextResponse } from "next/server";
import { loadAll, publicAvailability } from "@/lib/bookings";

export const dynamic = "force-dynamic";

/** Weeks on sale. With ?zone=&lat=&lng=&yard= the weeks are checked for room for that home. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const lat = Number(q.get("lat"));
  const lng = Number(q.get("lng"));
  const zoneId = q.get("zone") ?? "";
  const home = zoneId && Math.abs(lat - 53.7) < 0.5 && Math.abs(lng + 110) < 0.6 ? { zoneId, lat, lng, large: q.get("yard") === "large" } : undefined;
  const { settings, bookings, locks } = await loadAll();
  return NextResponse.json(publicAvailability(settings, bookings, locks, { home }), { headers: { "Cache-Control": "no-store" } });
}
