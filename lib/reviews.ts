import "server-only";
import { createHmac } from "crypto";

const secret = process.env.ADMIN_SESSION_SECRET || `asran:${process.env.ADMIN_PASSWORD || "dev"}`;

/** Signature so only the customer who got the email can review that cut. */
export function reviewToken(code: string, date: string) {
  return createHmac("sha256", `${secret}:reviews`).update(`${code}:${date}`).digest("hex").slice(0, 24);
}

export function reviewLink(siteUrl: string, code: string, date: string, rating?: number) {
  return `${siteUrl}/review/${code}?d=${date}&t=${reviewToken(code, date)}${rating ? `&r=${rating}` : ""}`;
}
