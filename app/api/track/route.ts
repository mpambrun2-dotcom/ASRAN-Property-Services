import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { todayInSask } from "@/lib/pricing";
import { recordStat } from "@/lib/store";

export const dynamic = "force-dynamic";

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|vercel/i;
const salt = process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD || "asran";

/**
 * Counts a page view, an app install or an app open. No cookies and nothing personal is stored:
 * a visitor is a one-way hash of their network address and browser that changes every day.
 */
export async function POST(request: Request) {
  const ua = request.headers.get("user-agent") ?? "";
  if (!ua || BOT.test(ua)) return new NextResponse(null, { status: 204 });
  const body = (await request.json().catch(() => ({}))) as { e?: string };
  const field = body.e === "install" ? "installs" : body.e === "app" ? "appOpens" : body.e === "view" ? "views" : null;
  if (!field) return new NextResponse(null, { status: 204 });
  const date = todayInSask();
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const id = createHash("sha256").update(`${salt}:${date}:${ip}:${ua}`).digest("hex").slice(0, 20);
  await recordStat(date, field, id).catch((e) => console.error("[track]", e));
  return new NextResponse(null, { status: 204 });
}
