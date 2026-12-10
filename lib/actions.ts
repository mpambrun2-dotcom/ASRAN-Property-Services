import "server-only";
import { WORKERS } from "./config";
import { updateBooking } from "./bookings";
import { sendBookingConfirmed } from "./email";
import { syncHomeFromBooking } from "./homes-server";
import { weekStart } from "./planner";
import { afterPayment } from "./schedule";
import { getSettings } from "./store";
import type { Booking, BookedCut } from "./types";

export type AdminAction =
  | { type: "confirm"; paymentNote?: string; notify?: boolean; by?: string }
  | { type: "cancel"; reason?: string }
  | { type: "reopen"; holdHours?: number }
  | { type: "assign"; workerId: string }
  | { type: "cutStatus"; date: string; status: NonNullable<BookedCut["status"]> }
  | { type: "notes"; adminNotes: string };

export class ActionError extends Error {}

export async function applyAction(code: string, action: AdminAction): Promise<Booking | null> {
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
          cuts: b.cuts.map((c) => (c.date && weekStart(c.date) === weekStart(action.date) ? { ...c, status: action.status } : c)),
          history: log(`Cut on ${action.date} marked ${action.status}.`),
        };
      case "notes":
        return { ...b, adminNotes: action.adminNotes.slice(0, 2000) };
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
  // Same-day / late-evening customers hear right away; a day that's now full alerts Ray.
  if (updated && action.type === "confirm" && updated.paidAt === now) await afterPayment(code).catch((e) => console.error("[afterPayment]", e));
  return updated;
}
