import "server-only";
import { WORKERS } from "./config";
import { BookingError, loadAll, placeQueued, scheduleCredit, updateBooking } from "./bookings";
import { sendBookingConfirmed, sendWeekBooked } from "./email";
import { syncHomeFromBooking } from "./homes-server";
import { fillConfirmedDays, refreshAlerts } from "./schedule";
import { getSettings, saveBooking, withLock } from "./store";
import type { Booking, BookedCut } from "./types";

export type AdminAction =
  | { type: "confirm"; paymentNote?: string; notify?: boolean; by?: string }
  | { type: "cancel"; reason?: string }
  | { type: "reopen"; holdHours?: number }
  | { type: "assign"; workerId: string }
  | { type: "cutStatus"; date: string; status: NonNullable<BookedCut["status"]> }
  | { type: "notes"; adminNotes: string }
  | { type: "scheduleCredit"; week: string };

export class ActionError extends Error {}

export async function applyAction(code: string, action: AdminAction): Promise<Booking | null> {
  if (action.type === "scheduleCredit") {
    try {
      const b = await scheduleCredit(code, action.week, "owner");
      await sendWeekBooked(b, action.week, "credit");
      await fillConfirmedDays(code);
      await refreshAlerts();
      return b;
    } catch (err) {
      if (err instanceof BookingError) throw new ActionError(err.message);
      throw err;
    }
  }
  const now = new Date().toISOString();
  let notifyConfirmed = false;

  const updated = await updateBooking(code, (b) => {
    const log = (event: string) => [...b.history, { at: now, event }];
    switch (action.type) {
      case "confirm": {
        if (b.status === "confirmed") return b;
        if (b.status === "cancelled") throw new ActionError("This booking was cancelled. Reopen it first.");
        notifyConfirmed = action.notify !== false;
        return {
          ...b,
          status: "confirmed",
          holdExpiresAt: null,
          paidAt: now,
          paymentNote: action.paymentNote ?? "",
          history: log(`Payment confirmed${action.by ? ` by ${action.by}` : ""}${action.paymentNote ? ` - ${action.paymentNote}` : ""}.`),
        };
      }
      case "cancel":
        return { ...b, status: "cancelled", holdExpiresAt: null, history: log(`Cancelled${action.reason ? ` - ${action.reason}` : ""}.`) };
      case "reopen": {
        const hours = action.holdHours ?? 6;
        return {
          ...b,
          status: "pending",
          holdExpiresAt: new Date(Date.now() + hours * 3600_000).toISOString(),
          history: log(`Reopened with a new ${hours}-hour payment hold.`),
        };
      }
      case "assign": {
        const worker = WORKERS.find((w) => w.id === action.workerId);
        if (!worker) throw new ActionError("Unknown worker.");
        return { ...b, workerId: worker.id, history: log(`Assigned to ${worker.name}.`) };
      }
      case "cutStatus":
        return {
          ...b,
          cuts: b.cuts.map((c) => (c.date === action.date ? { ...c, status: action.status } : c)),
          history: log(`Cut on ${action.date} marked ${action.status}.`),
        };
      case "notes":
        return { ...b, adminNotes: action.adminNotes.slice(0, 2000) };
      default:
        return b;
    }
  });

  if (updated && action.type === "confirm" && updated.paidAt === now) {
    const homeId = await syncHomeFromBooking(updated).catch(() => updated.homeId);
    if (homeId && homeId !== updated.homeId) {
      const linked = await updateBooking(code, (b) => ({ ...b, homeId }));
      if (linked) Object.assign(updated, linked);
    }
  }
  if (updated && notifyConfirmed) await sendBookingConfirmed(updated, await getSettings());
  // Paid after pre-booking filled and the season is already open: give them their first week now.
  let result = updated;
  if (updated && action.type === "confirm" && updated.queued) {
    const placed = await withLock(async () => {
      const { settings, bookings, locks } = await loadAll();
      const fresh = bookings.find((x) => x.code === code);
      const u = fresh ? placeQueued(fresh, { settings, bookings, locks }) : null;
      if (u) await saveBooking(u);
      return u;
    });
    if (placed) {
      await sendWeekBooked(placed, placed.cuts[placed.cuts.length - 1].date, "season");
      result = placed;
    }
  }
  if (updated && action.type === "confirm") await fillConfirmedDays(code).catch((e) => console.error("[fill]", e));
  if (updated && (action.type === "confirm" || action.type === "cancel" || action.type === "reopen" || action.type === "cutStatus")) await refreshAlerts().catch((e) => console.error("[alerts]", e));
  return result;
}
