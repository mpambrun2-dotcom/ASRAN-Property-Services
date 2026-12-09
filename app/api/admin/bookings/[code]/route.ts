import { NextResponse } from "next/server";
import { ActionError, applyAction, type AdminAction } from "@/lib/actions";
import { isAdmin } from "@/lib/auth";

export async function PATCH(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const { code } = await params;
  const action = (await request.json().catch(() => null)) as AdminAction | null;
  if (!action?.type) return NextResponse.json({ error: "Missing action." }, { status: 400 });
  try {
    const booking = await applyAction(code, { ...action, ...(action.type === "confirm" ? { by: "owner dashboard" } : {}) });
    if (!booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    return NextResponse.json({ booking });
  } catch (err) {
    if (err instanceof ActionError) return NextResponse.json({ error: err.message }, { status: 409 });
    throw err;
  }
}
