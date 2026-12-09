import { NextResponse } from "next/server";
import { isAutomation } from "@/lib/auth";
import { loadAll } from "@/lib/bookings";

export const dynamic = "force-dynamic";

/** For the scheduled e-transfer checker: bookings waiting on payment. */
export async function GET(request: Request) {
  if (!isAutomation(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const { bookings } = await loadAll();
  const pending = bookings
    .filter((b) => b.status === "pending" || (b.status === "expired" && Date.now() - new Date(b.updatedAt).getTime() < 48 * 3600_000))
    .map((b) => ({ code: b.code, status: b.status, email: b.email, name: b.name, total: b.total, createdAt: b.createdAt, holdExpiresAt: b.holdExpiresAt, house: b.houseNumberDisplay }));
  return NextResponse.json({ pending });
}
