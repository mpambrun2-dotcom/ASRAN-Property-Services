import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { sanitizeHomePatch } from "@/lib/homes";
import { deleteAddedHome, listHomes, saveHome, withLock } from "@/lib/store";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { id } = await params;
  const patch = sanitizeHomePatch(await request.json().catch(() => null));
  if (!patch) return NextResponse.json({ error: "Nothing to save." }, { status: 400 });
  const home = await withLock(async () => {
    const current = (await listHomes()).find((h) => h.id === id);
    if (!current) return null;
    const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
    await saveHome(next);
    return next;
  });
  if (!home) return NextResponse.json({ error: "Home not found." }, { status: 404 });
  return NextResponse.json({ home });
}

/** Only homes added by hand can be removed. Satellite homes are marked "Not a home" instead. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { id } = await params;
  const home = (await listHomes()).find((h) => h.id === id);
  if (!home) return NextResponse.json({ error: "Home not found." }, { status: 404 });
  if (home.source !== "added") return NextResponse.json({ error: "Mark satellite homes as 'Not a home' instead." }, { status: 422 });
  await deleteAddedHome(id);
  return NextResponse.json({ ok: true });
}
