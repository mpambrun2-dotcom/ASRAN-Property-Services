import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { listReviews, saveReview } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const reviews = (await listReviews()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return NextResponse.json({ reviews });
}

/** Show or hide a review on the homepage: { id, featured }. Only reviews the customer allowed can be shown. */
export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { id, featured } = (await request.json().catch(() => ({}))) as { id?: string; featured?: boolean };
  const r = (await listReviews()).find((x) => x.id === id);
  if (!r) return NextResponse.json({ error: "Review not found." }, { status: 404 });
  if (featured && !r.publicOk) return NextResponse.json({ error: "This customer didn't allow posting their review." }, { status: 422 });
  await saveReview({ ...r, featured: featured === true });
  return NextResponse.json({ ok: true });
}
