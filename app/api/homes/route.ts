import { NextResponse } from "next/server";
import { listHomes } from "@/lib/store";

/** Public: just the home locations (no names or notes) so customers can tap their house. */
export async function GET() {
  const homes = (await listHomes()).filter((h) => h.status !== "not-a-home").map((h) => [h.id, h.lat, h.lng]);
  return NextResponse.json({ homes }, { headers: { "Cache-Control": "public, max-age=300" } });
}
