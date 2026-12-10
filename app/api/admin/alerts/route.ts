import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { refreshAlerts } from "@/lib/schedule";
import { listAlerts, saveAlert } from "@/lib/store";

export const dynamic = "force-dynamic";

/** Open alerts, newest first. ?refresh=1 re-checks the weeks first. */
export async function GET(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (new URL(request.url).searchParams.get("refresh") === "1") await refreshAlerts().catch((e) => console.error("[alerts]", e));
  const all = Object.values(await listAlerts());
  const open = all.filter((a) => !a.resolvedAt).sort((a, b) => b.at.localeCompare(a.at));
  return NextResponse.json({ alerts: open });
}

/** Dismiss an info alert: { id }. */
export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { id } = (await request.json().catch(() => ({}))) as { id?: string };
  const all = await listAlerts();
  const a = id ? all[id] : null;
  if (!a) return NextResponse.json({ error: "Not found." }, { status: 404 });
  await saveAlert({ ...a, resolvedAt: new Date().toISOString() });
  return NextResponse.json({ ok: true });
}
