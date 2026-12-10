import "server-only";
import { eveningHeadsUp, morningOnTheWay } from "./schedule";

export function cronAuthorized(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const tokens = [process.env.CRON_SECRET, process.env.AUTOMATION_TOKEN].filter(Boolean);
  return tokens.some((t) => auth === `Bearer ${t}`);
}

/** 6 PM: tell tomorrow's customers we're coming (anyone not already told). */
export async function runEvening(now = new Date()) {
  return eveningHeadsUp(now);
}

/** 6 AM: "we're on our way today" to today's customers. */
export async function runMorning(now = new Date()) {
  return morningOnTheWay(now);
}
