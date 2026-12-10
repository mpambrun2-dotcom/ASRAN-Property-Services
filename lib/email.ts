import "server-only";
import { BUSINESS, type Settings } from "./config";
import { money, prettyDate, prettyDateTime } from "./pricing";
import type { Booking } from "./types";

const apiKey = process.env.RESEND_API_KEY;
const from = process.env.ASRAN_FROM_EMAIL || "ASRAN Property Services <bookings@asranlawn.com>";
const ownerEmail = process.env.ASRAN_LEAD_NOTIFY_EMAIL || BUSINESS.email;
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://asranlawn.com";

async function send(to: string, subject: string, html: string, replyTo?: string): Promise<boolean> {
  if (!apiKey) {
    console.warn(`[email skipped - RESEND_API_KEY not set] to=${to} subject=${subject}`);
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html, reply_to: replyTo }),
    });
    if (!res.ok) console.error("[email failed]", res.status, await res.text());
    return res.ok;
  } catch (err) {
    console.error("[email error]", err);
    return false;
  }
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function cutRows(b: Booking) {
  return b.cuts
    .map((c) => {
      const when = c.serviceDate
        ? prettyDate(c.serviceDate, { year: "numeric" })
        : c.date
          ? `Week of ${prettyDate(c.date, { year: "numeric" })}`
          : b.kind === "waitlist"
            ? "Week 2 or later (we'll place you when the season opens)"
            : "Prepaid cut: pick your week any time";
      const price = c.prepaid ? "Prepaid $0" : money(c.total);
      return (
        `<tr><td style="padding:6px 10px;border-bottom:1px solid #e5e0d0">${when}</td>` +
        `<td style="padding:6px 10px;border-bottom:1px solid #e5e0d0;text-align:right">${price}</td></tr>`
      );
    })
    .join("");
}

function shell(title: string, body: string) {
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1d2a20">
  <div style="background:#0f2a1a;color:#e6c068;padding:18px 22px;font-size:20px;font-weight:bold">ASRAN Property Services</div>
  <div style="padding:22px;background:#fbf8ef;border:1px solid #e5e0d0">
  <h2 style="margin-top:0;color:#0f2a1a">${title}</h2>${body}</div>
  <p style="font-size:12px;color:#6b6b5f;padding:10px 22px">Indigenous-owned lawn care - ${BUSINESS.serviceArea} - ${BUSINESS.website}</p></div>`;
}

export async function sendBookingCreated(b: Booking, settings: Settings) {
  const link = `${siteUrl}/book/${b.code}`;
  const customerBody =
    b.status === "waitlist"
      ? `<p>Hi ${esc(b.name)},</p><p>All ${settings.homeCap} homes for the ${settings.seasonYear} season are currently booked, so you are on our <b>waitlist</b> (reference <b>${b.code}</b>). Please do <b>not</b> send payment. We will email you if a spot opens up.</p>`
      : `<p>Hi ${esc(b.name)},</p>
<p>Your dates are <b>on hold for ${settings.holdHours} hours</b> (until ${prettyDateTime(b.holdExpiresAt!)}). To secure them, send an Interac e-transfer:</p>
<table style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #e5e0d0;margin:10px 0">
<tr><td style="padding:8px 10px">Send to</td><td style="padding:8px 10px"><b>${settings.etransferEmail}</b></td></tr>
<tr><td style="padding:8px 10px">Exact amount</td><td style="padding:8px 10px"><b>${money(b.total)}</b></td></tr>
<tr><td style="padding:8px 10px">Message</td><td style="padding:8px 10px"><b>${b.code}</b></td></tr>
<tr><td style="padding:8px 10px">Send from</td><td style="padding:8px 10px">${esc(b.email)} (the email you booked with)</td></tr></table>
<p>If the e-transfer isn't received within ${settings.holdHours} hours, the dates are released to other customers.</p>
<h3 style="color:#0f2a1a">Your cuts - house #${esc(b.houseNumberDisplay)}</h3>
<table style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #e5e0d0">${cutRows(b)}
<tr><td style="padding:8px 10px"><b>Total</b></td><td style="padding:8px 10px;text-align:right"><b>${money(b.total)}</b></td></tr></table>`;

  await Promise.all([
    send(
      b.email,
      b.status === "waitlist" ? `You're on the ASRAN waitlist (${b.code})` : `Action needed: send ${money(b.total)} to secure your ASRAN booking (${b.code})`,
      shell(b.status === "waitlist" ? "You're on the waitlist" : "Your booking is on hold", `${customerBody}<p><a href="${link}">View your booking</a></p>`),
      settings.etransferEmail,
    ),
    send(
      ownerEmail,
      `${b.status === "waitlist" ? "Waitlist" : "New pre-booking"}: #${b.houseNumberDisplay} - ${money(b.total)} - ${b.code}`,
      shell(
        `${b.status === "waitlist" ? "Waitlist entry" : "New booking - watch for e-transfer"}`,
        `<p><b>${esc(b.name)}</b>${b.businessName ? ` (${esc(b.businessName)})` : ""} - house #${esc(b.houseNumberDisplay)} - ${esc(b.area)}<br>
${esc(b.email)} - ${esc(b.phone)}</p><p>Expected e-transfer: <b>${money(b.total)}</b> from <b>${esc(b.email)}</b>, message <b>${b.code}</b>.
${b.holdExpiresAt ? `Hold ends ${prettyDateTime(b.holdExpiresAt)}.` : ""}</p>
<table style="width:100%;border-collapse:collapse;background:#fff">${cutRows(b)}</table>
<p><a href="${siteUrl}/admin">Open the owner dashboard</a></p>`,
      ),
      b.email,
    ),
  ]);
}

export async function sendBookingConfirmed(b: Booking, settings: Settings) {
  await send(
    b.email,
    `Confirmed: your ASRAN lawn cuts are booked (${b.code})`,
    shell(
      "Payment received - you're booked!",
      `<p>Hi ${esc(b.name)},</p><p>We received your e-transfer of <b>${money(b.total)}</b>. Your ${settings.seasonYear} cuts for house #${esc(
        b.houseNumberDisplay,
      )} are confirmed:</p><table style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #e5e0d0">${cutRows(b)}</table>
<p>Please keep gates unlocked and pets inside on your cut days. If weather delays a cut, we'll move it to the next available day and let you know.</p>
<p>Kinanâskomitin - thank you for supporting a local Indigenous-owned business.</p>`,
    ),
    settings.etransferEmail,
  );
}

/** 6 PM the evening before: "We're cutting tomorrow." */
export async function sendHeadsUp(b: Booking, date: string, moved: boolean) {
  const day = prettyDate(date, { year: "numeric" });
  const body = `<p>Hi ${esc(b.name)},</p>
<p><b>We're cutting your lawn tomorrow, ${day}</b> (house #${esc(b.houseNumberDisplay)}).${
    moved ? " That's a different day from your area's usual day this week, so we can keep our routes full." : ""
  }</p>
<p>To help us get it done quickly:</p>
<ul>
<li>Pick up toys, hoses, garbage and anything else on the lawn.</li>
<li>${b.dogs ? "<b>Please keep your dogs inside</b> while we're there." : "Keep pets inside while we're there."}</li>
<li>Unlock any gates we need to get through${b.access ? ` (your note: ${esc(b.access)})` : ""}.</li>
</ul>
<p>Need to change something? Reply to this email or call us as soon as you can.</p>`;
  return send(b.email, `We're cutting your lawn tomorrow (${day})`, shell("See you tomorrow", body), ownerEmail);
}

/** Morning of: "We're on our way today." */
export async function sendOnTheWay(b: Booking, date: string) {
  const body = `<p>Hi ${esc(b.name)},</p>
<p><b>ASRAN is cutting your lawn today</b> (house #${esc(b.houseNumberDisplay)}). Please make sure the yard is clear, ${
    b.dogs ? "your dogs are inside" : "pets are inside"
  } and gates are unlocked.</p><p>Thank you for supporting a local, Indigenous-owned business.</p>`;
  return send(b.email, `We're cutting your lawn today`, shell("We're on our way today", body), ownerEmail);
}

/** Ray confirmed the day: tell the customer their cut day right away. */
export async function sendDayConfirmed(b: Booking, date: string) {
  const day = prettyDate(date, { year: "numeric", weekday: "long", month: "long" });
  const body = `<p>Hi ${esc(b.name)},</p>
<p><b>Your lawn cut is booked for ${day}</b> (house #${esc(b.houseNumberDisplay)}).</p>
<p>Before we come, please pick up toys, hoses and garbage on the lawn, ${b.dogs ? "<b>keep your dogs inside</b>" : "keep pets inside"}, and unlock any gates we need${b.access ? ` (your note: ${esc(b.access)})` : ""}.</p>
<p>See your booking any time: <a href="${siteUrl}/book/${b.code}">${siteUrl}/book/${b.code}</a></p>`;
  return send(b.email, `Your lawn cut day: ${day}`, shell("Your cut day is set", body), ownerEmail);
}

/** A rain day moved their cut. */
export async function sendDayChanged(b: Booking, fromDate: string, toDate: string) {
  const to = prettyDate(toDate, { year: "numeric", weekday: "long", month: "long" });
  const body = `<p>Hi ${esc(b.name)},</p>
<p>Weather kept us from cutting on ${prettyDate(fromDate, { weekday: "long", month: "long", day: "numeric" })}, so everything moved over one day.</p>
<p><b>Your new cut day is ${to}</b> (house #${esc(b.houseNumberDisplay)}). Thank you for your patience.</p>`;
  return send(b.email, `New lawn cut day: ${to}`, shell("Your cut day moved", body), ownerEmail);
}

/** To Ray: a day has 20 paid homes and is waiting for him to confirm it. */
export async function sendDayFullToOwner(date: string, homes: number) {
  const day = prettyDate(date, { year: "numeric", weekday: "long", month: "long" });
  const body = `<p><b>${day} is full: ${homes} paid homes.</b></p>
<p>Open your dashboard, check the route on the Routes tab, and press <b>Confirm day</b>. The customers get their cut day by email as soon as you confirm.</p>
<p><a href="https://owner.asranlawn.com/admin">Open the owner dashboard</a></p>`;
  return send(ownerEmail, `IMPORTANT: ${day} is full - please confirm the route`, shell("A day is ready to confirm", body));
}
