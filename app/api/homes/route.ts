import { NextResponse } from "next/server";
import { yardOf } from "@/lib/homes";
import { listHomes } from "@/lib/store";

/** Public: just the home locations and yard size (no names or notes) so customers can tap their house. */
export async function GET() {
  const all = await listHomes();
  const homes = all.filter((h) => h.status !== "not-a-home").map((h) => [h.id, h.lat, h.lng, yardOf(h, all) === "large" ? "l" : "s"]);
  return NextResponse.json({ homes }, { headers: { "Cache-Control": "public, max-age=300" } });
}
