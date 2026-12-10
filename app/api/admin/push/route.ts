import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { pushPublicKey, sendPush } from "@/lib/push";
import { savePushSub } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  return NextResponse.json({ publicKey: pushPublicKey() });
}

/** Save this phone for alerts: { subscription }, or send a test: { test: true }. */
export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }; test?: boolean };
  if (body.test) return NextResponse.json({ sent: await sendPush("ASRAN alerts are on", "You'll get a notification like this when a day is fully booked.") });
  const s = body.subscription;
  if (!s?.endpoint || !s.keys?.p256dh || !s.keys?.auth) return NextResponse.json({ error: "Invalid subscription." }, { status: 400 });
  const id = createHash("sha256").update(s.endpoint).digest("hex").slice(0, 32);
  await savePushSub(id, { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth }, at: new Date().toISOString() });
  return NextResponse.json({ ok: true });
}
