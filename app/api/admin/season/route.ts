import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { openRegularSeason } from "@/lib/bookings";
import { getSettings, saveSettings } from "@/lib/store";

/** Ray opens the regular season ($55, week 2+) and the waitlist is placed into weeks. */
export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { open?: boolean };
  const settings = await getSettings();
  if (body.open === false) {
    await saveSettings({ ...settings, regularSeasonOpen: false });
    return NextResponse.json({ open: false });
  }
  await saveSettings({ ...settings, regularSeasonOpen: true });
  const result = await openRegularSeason();
  return NextResponse.json({ open: true, ...result });
}
