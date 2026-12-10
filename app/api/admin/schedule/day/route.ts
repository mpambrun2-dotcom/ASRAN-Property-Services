import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { confirmDay, DayError, rainDay, unconfirmDay } from "@/lib/schedule";

/** Ray's day buttons: {date, action: "confirm" | "unconfirm" | "rain"}. */
export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { date?: string; action?: string };
  if (!body.date || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) return NextResponse.json({ error: "Pick a day." }, { status: 400 });
  try {
    if (body.action === "confirm") return NextResponse.json(await confirmDay(body.date));
    if (body.action === "unconfirm") return NextResponse.json(await unconfirmDay(body.date));
    if (body.action === "rain") return NextResponse.json(await rainDay(body.date));
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    if (err instanceof DayError) return NextResponse.json({ error: err.message }, { status: 409 });
    throw err;
  }
}
