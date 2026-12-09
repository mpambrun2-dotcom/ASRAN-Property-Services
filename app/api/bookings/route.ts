import { NextResponse } from "next/server";
import { BookingError, createBooking, parseCreateInput, toPublic } from "@/lib/bookings";
import { sendBookingCreated } from "@/lib/email";
import { getSettings } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  // Simple spam trap: real visitors never fill the hidden "website" field.
  if (typeof body.website === "string" && body.website.length > 0) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const booking = await createBooking(parseCreateInput(body));
    const settings = await getSettings();
    await sendBookingCreated(booking, settings);
    return NextResponse.json({ booking: toPublic(booking, settings) }, { status: 201 });
  } catch (err) {
    if (err instanceof BookingError) return NextResponse.json({ error: err.message, field: err.field }, { status: 422 });
    console.error(err);
    return NextResponse.json({ error: "Something went wrong saving your booking. Please try again or email us." }, { status: 500 });
  }
}
