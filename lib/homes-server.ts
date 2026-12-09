import "server-only";
import { blankHome, type Home } from "./homes";
import { listHomes, saveHome, withLock } from "./store";
import type { Booking } from "./types";

/**
 * When a booking is paid, copy what the customer told us onto the housing map.
 * Returns the housing-map id (new if the customer pinned a home that wasn't mapped yet).
 */
export async function syncHomeFromBooking(b: Booking): Promise<string | null> {
  if (b.lat == null || b.lng == null) return b.homeId ?? null;
  return withLock(async () => {
    const homes = await listHomes();
    let home: Home | undefined = b.homeId ? homes.find((h) => h.id === b.homeId) : undefined;
    if (!home) {
      const next = homes.filter((h) => h.source === "added").reduce((m, h) => Math.max(m, Number(h.id.slice(1)) || 0), 4999) + 1;
      home = blankHome(`A${next}`, b.lat!, b.lng!, "added");
    }
    const updated: Home = {
      ...home,
      status: home.status === "not-a-home" ? "detected" : home.status,
      houseNumber: b.houseNumberDisplay || home.houseNumber,
      residentName: b.homeownerName || home.residentName,
      phone: b.isHomeowner ? b.phone : home.phone,
      dogs: b.dogs,
      access: b.access || home.access,
      notes: home.notes,
      updatedAt: new Date().toISOString(),
    };
    await saveHome(updated);
    return updated.id;
  });
}
