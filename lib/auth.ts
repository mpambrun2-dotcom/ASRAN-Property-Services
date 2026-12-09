import "server-only";
import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

const COOKIE = "asran_admin";
const password = process.env.ADMIN_PASSWORD || "";
const secret = process.env.ADMIN_SESSION_SECRET || `asran:${password}`;
const automationToken = process.env.AUTOMATION_TOKEN || "";

function sign(value: string) {
  return createHmac("sha256", secret).update(value).digest("hex");
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function adminConfigured() {
  return password.length >= 8;
}

export function checkPassword(attempt: string) {
  return adminConfigured() && safeEqual(attempt, password);
}

export function sessionValue() {
  const expires = Date.now() + 1000 * 60 * 60 * 24 * 60; // 60 days
  return `${expires}.${sign(String(expires))}`;
}

export const sessionCookieName = COOKIE;

export async function isAdmin(): Promise<boolean> {
  if (!adminConfigured()) return false;
  const value = (await cookies()).get(COOKIE)?.value;
  if (!value) return false;
  const [expires, sig] = value.split(".");
  if (!expires || !sig || Number(expires) < Date.now()) return false;
  return safeEqual(sig, sign(expires));
}

/** Bearer token used by the scheduled e-transfer checker. */
export function isAutomation(request: Request): boolean {
  if (automationToken.length < 24) return false;
  const header = request.headers.get("authorization") || "";
  if (header && safeEqual(header, `Bearer ${automationToken}`)) return true;
  // The scheduled checker reaches the site through Vercel's own fetch tool, which can't send headers.
  const key = new URL(request.url).searchParams.get("key") || "";
  return key.length > 0 && safeEqual(key, automationToken);
}
