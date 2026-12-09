import { NextResponse } from "next/server";
import { cronAuthorized, runEvening } from "@/lib/cron";

export const dynamic = "force-dynamic";

/** Runs 6 PM Saskatchewan time (00:00 UTC): emails tomorrow's customers. */
export async function GET(request: Request) {
  if (!cronAuthorized(request)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  return NextResponse.json(await runEvening());
}
