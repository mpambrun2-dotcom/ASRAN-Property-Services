import { isAdmin } from "@/lib/auth";
import { loadAll } from "@/lib/bookings";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

/** Route sheet: one row per scheduled cut. ?date=YYYY-MM-DD for a single day. */
export async function GET(request: Request) {
  if (!(await isAdmin())) return new Response("Not signed in.", { status: 401 });
  const date = new URL(request.url).searchParams.get("date");
  const { bookings } = await loadAll();
  const rows = [["Date", "House #", "Area", "Name", "Business", "Phone", "Email", "Type", "Trim", "Blow", "Cut price", "Status", "Payment", "Worker", "Directions", "Code"]];
  for (const b of bookings) {
    if (b.status === "cancelled" || b.status === "expired") continue;
    for (const c of b.cuts) {
      if (!c.date) continue;
      if (date && (c.serviceDate ?? c.date) !== date) continue;
      rows.push([c.serviceDate ?? `week of ${c.date}`, b.houseNumberDisplay, b.area, b.name, b.businessName, b.phone, b.email, b.customerType, b.addons.trim ? "Yes" : "", b.addons.blow ? "Yes" : "", String(c.total), c.status ?? "scheduled", b.status, b.workerId, b.directions, b.code]);
    }
  }
  rows.sort((a, b) => (a === rows[0] ? -1 : b === rows[0] ? 1 : (a[0] + a[2] + a[1]).localeCompare(b[0] + b[2] + b[1], undefined, { numeric: true })));
  const csv = rows.map((r) => r.map(cell).join(",")).join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="asran-route-${date ?? "season"}.csv"`,
    },
  });
}
