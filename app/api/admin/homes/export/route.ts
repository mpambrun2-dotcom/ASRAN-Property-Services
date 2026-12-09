import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { HOME_STATUS_LABEL } from "@/lib/homes";
import { getSettings, listHomes } from "@/lib/store";
import { zoneAt } from "@/lib/zones";

/** Download the housing map: ?format=csv (spreadsheet) or ?format=geojson (mapping software). */
export async function GET(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const format = new URL(request.url).searchParams.get("format") === "geojson" ? "geojson" : "csv";
  const { zones } = await getSettings();
  const homes = (await listHomes()).filter((h) => h.status !== "not-a-home");
  const stamp = new Date().toISOString().slice(0, 10);
  const rows = homes.map((h) => {
    const z = zoneAt(zones, [h.lat, h.lng]);
    return { ...h, zone: z ? z.name : "", zoneColour: z ? z.code : "" };
  });

  if (format === "geojson") {
    const body = {
      type: "FeatureCollection",
      name: `ASRAN housing map ${stamp}`,
      features: rows.map((h) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [h.lng, h.lat] },
        properties: {
          id: h.id,
          houseNumber: h.houseNumber,
          zone: h.zone,
          status: HOME_STATUS_LABEL[h.status],
          source: h.source,
          footprintM2: h.areaM2,
          dogs: h.dogs,
          access: h.access,
          notes: h.notes,
          updatedAt: h.updatedAt,
        },
      })),
    };
    return new NextResponse(JSON.stringify(body), {
      headers: { "Content-Type": "application/geo+json", "Content-Disposition": `attachment; filename="asran-housing-map-${stamp}.geojson"` },
    });
  }

  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const head = ["ID", "House number", "Zone colour", "Zone", "Status", "Registered homeowner", "Phone", "Dogs", "Access", "Notes", "Latitude", "Longitude", "Footprint m2", "Source", "Last updated"];
  const lines = rows.map((h) =>
    [h.id, h.houseNumber, h.zoneColour, h.zone, HOME_STATUS_LABEL[h.status], h.residentName, h.phone, h.dogs ? "Yes" : "", h.access, h.notes, h.lat, h.lng, h.areaM2 || "", h.source === "added" ? "Added by hand" : "Satellite", h.updatedAt ?? ""]
      .map(esc)
      .join(","),
  );
  return new NextResponse([head.map(esc).join(","), ...lines].join("\n"), {
    headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="asran-housing-map-${stamp}.csv"` },
  });
}
