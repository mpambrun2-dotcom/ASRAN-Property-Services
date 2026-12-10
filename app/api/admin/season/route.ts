import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { openRegularSeason } from "@/lib/bookings";
import { sendWeekBooked } from "@/lib/email";
import { fillConfirmedDays, refreshAlerts } from "@/lib/schedule";

export const dynamic = "force-dynamic";

/** Owner opens the regular season ($55 weeks). Paid customers on the week 2 list get their first week. */
export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { open } = (await request.json().catch(() => ({}))) as { open?: boolean };
  if (open !== true) return NextResponse.json({ error: "Missing confirmation." }, { status: 400 });
  const { placed, notPlaced } = await openRegularSeason();
  for (const b of placed) {
    await sendWeekBooked(b, b.cuts[b.cuts.length - 1].date, "season");
    await fillConfirmedDays(b.code).catch((e) => console.error("[fill]", e));
  }
  await refreshAlerts().catch((e) => console.error("[alerts]", e));
  return NextResponse.json({ placed: placed.length, notPlaced: notPlaced.map((b) => b.code) });
}
