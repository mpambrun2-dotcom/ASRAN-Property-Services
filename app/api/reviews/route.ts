import { NextResponse } from "next/server";
import { sendPush } from "@/lib/push";
import { reviewToken } from "@/lib/reviews";
import { addAlertIfNew, getBooking, getSettings, listReviews, saveReview, type Review } from "@/lib/store";

export const dynamic = "force-dynamic";

/** A customer's review of one cut: { code, d, t, rating, comment, publicOk }. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { code?: string; d?: string; t?: string; rating?: number; comment?: string; publicOk?: boolean };
  const code = (body.code ?? "").toUpperCase();
  const date = body.d ?? "";
  if (!code || !/^\d{4}-\d{2}-\d{2}$/.test(date) || body.t !== reviewToken(code, date)) return NextResponse.json({ error: "This review link isn't valid." }, { status: 403 });
  const rating = Math.round(Number(body.rating));
  if (!(rating >= 1 && rating <= 5)) return NextResponse.json({ error: "Please choose 1 to 5 stars." }, { status: 422 });
  const b = await getBooking(code);
  if (!b) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  const settings = await getSettings();
  const zone = settings.zones.find((z) => z.id === b.zoneId);
  const id = `${code}:${date}`;
  const old = (await listReviews()).find((r) => r.id === id);
  const now = new Date().toISOString();
  const review: Review = {
    id,
    code,
    serviceDate: date,
    rating,
    comment: (body.comment ?? "").trim().slice(0, 1000),
    publicOk: body.publicOk === true,
    firstName: b.name.trim().split(/\s+/)[0]?.slice(0, 30) ?? "",
    area: zone?.name ?? "",
    createdAt: old?.createdAt ?? now,
    updatedAt: now,
    // A changed review comes off the website until the owner looks at it again.
    featured: false,
  };
  await saveReview(review);
  // Low ratings go straight to the owner's phone and dashboard.
  if (rating <= 3) {
    const a = {
      id: `review:${id}:${rating}`,
      at: now,
      kind: "info" as const,
      date: null,
      title: `${rating}-star review from house #${b.houseNumberDisplay}`,
      body: review.comment ? `"${review.comment.slice(0, 160)}"` : "No comment left. Check the Reviews tab.",
      resolvedAt: null,
    };
    if (await addAlertIfNew(a)) await sendPush(a.title, a.body, "/admin?tab=reviews");
  }
  return NextResponse.json({ ok: true });
}
