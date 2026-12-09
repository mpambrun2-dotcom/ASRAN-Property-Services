import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { blankHome, sanitizeHomePatch } from "@/lib/homes";
import { listHomes, saveHome, withLock } from "@/lib/store";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  return NextResponse.json({ homes: await listHomes() });
}

/** Add a home the satellite data missed. */
export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const patch = sanitizeHomePatch(await request.json().catch(() => null));
  if (!patch || patch.lat === undefined || patch.lng === undefined) return NextResponse.json({ error: "Tap the map where the home is." }, { status: 422 });
  const home = await withLock(async () => {
    const homes = await listHomes();
    const next = homes.filter((h) => h.source === "added").reduce((m, h) => Math.max(m, Number(h.id.slice(1)) || 0), 4999) + 1;
    const h = { ...blankHome(`A${next}`, patch.lat!, patch.lng!, "added"), ...patch, updatedAt: new Date().toISOString() };
    await saveHome(h);
    return h;
  });
  return NextResponse.json({ home });
}
