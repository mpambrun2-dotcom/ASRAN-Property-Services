import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { ReviewForm } from "@/components/ReviewForm";
import { prettyDate } from "@/lib/pricing";
import { reviewToken } from "@/lib/reviews";
import { getBooking } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "How did we do?", robots: { index: false, follow: false } };

export default async function ReviewPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ d?: string; t?: string; r?: string }> }) {
  const { code } = await params;
  const { d = "", t = "", r } = await searchParams;
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(d) && t === reviewToken(code.toUpperCase(), d);
  const b = valid ? await getBooking(code.toUpperCase()) : null;
  return (
    <>
      <SiteHeader />
      <main className="section">
        <div className="wrap" style={{ maxWidth: 640 }}>
          {b ? (
            <div className="panel">
              <h1 style={{ fontSize: "2rem", marginTop: 0 }}>How did we do?</h1>
              <p className="note">
                Your cut on {prettyDate(d, { weekday: "long", month: "long" })}, house #{b.houseNumberDisplay}.
              </p>
              <ReviewForm code={b.code} date={d} token={t} firstName={b.name.trim().split(/\s+/)[0] ?? ""} initialRating={Number(r) || 0} />
            </div>
          ) : (
            <div className="panel">
              <h1 style={{ fontSize: "2rem", marginTop: 0 }}>This link isn&apos;t working</h1>
              <p>Please use the link in your email from ASRAN, or reply to that email with your feedback.</p>
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
