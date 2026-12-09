import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { loadAll } from "@/lib/bookings";
import { storageMode } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { settings, bookings } = await loadAll();
  bookings.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return NextResponse.json({ settings, bookings, storage: storageMode(), emailReady: Boolean(process.env.RESEND_API_KEY) });
}
