import { NextResponse } from "next/server";
import { cronAuthorized, runMorning } from "@/lib/cron";

export const dynamic = "force-dynamic";

/** Runs 6 AM Saskatchewan time (12:00 UTC): locks tomorrow's route, emails today's customers. */
export async function GET(request: Request) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  return NextResponse.json(await runMorning());
}
