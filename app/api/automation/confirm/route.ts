import { NextResponse } from "next/server";
import { ActionError, applyAction } from "@/lib/actions";
import { isAutomation } from "@/lib/auth";
import { getBooking } from "@/lib/store";

export const dynamic = "force-dynamic";

type ConfirmInput = { code?: string; amount?: number; senderEmail?: string; messageHasCode?: boolean; reference?: string };

/** Confirms a booking after the checker matched an e-transfer (amount + sender email or booking code). */
export async function POST(request: Request) {
  if (!isAutomation(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  return confirm((await request.json().catch(() => ({}))) as ConfirmInput);
}

/** Same, as ?key=&code=&amount=&from=&hasCode=1&ref= (for the scheduled checker). */
export async function GET(request: Request) {
  if (!isAutomation(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const q = new URL(request.url).searchParams;
  return confirm({
    code: q.get("code") ?? undefined,
    amount: q.get("amount") ? Number(q.get("amount")) : undefined,
    senderEmail: q.get("from") ?? undefined,
    messageHasCode: q.get("hasCode") === "1",
    reference: q.get("ref") ?? undefined,
  });
}

async function confirm({ code: rawCode, amount, senderEmail, messageHasCode, reference }: ConfirmInput) {
  // Customers sometimes type the code in lower case in their e-transfer message.
  const code = (rawCode ?? "").trim().toUpperCase();
  if (!code) return NextResponse.json({ error: "Missing code." }, { status: 400 });
  const booking = await getBooking(code);
  if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  if (booking.status !== "pending") return NextResponse.json({ error: `Booking is ${booking.status}, not pending. Owner review needed.` }, { status: 409 });
  if (Number(amount) !== booking.total) return NextResponse.json({ error: `Amount ${amount} does not match ${booking.total}.` }, { status: 409 });
  // Interac notices don't always show the sender's email, so the booking code in the e-transfer message also counts.
  const emailMatches = (senderEmail || "").toLowerCase() === booking.email;
  if (!emailMatches && messageHasCode !== true)
    return NextResponse.json({ error: "Neither the sender email nor the e-transfer message matches this booking." }, { status: 409 });
  try {
    const updated = await applyAction(code, { type: "confirm", by: "e-transfer checker", paymentNote: `Interac e-transfer ${reference ?? ""}`.trim() });
    return NextResponse.json({ booking: updated });
  } catch (err) {
    if (err instanceof ActionError) return NextResponse.json({ error: err.message }, { status: 409 });
    throw err;
  }
}
