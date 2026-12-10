import "server-only";
import { BUSINESS, type Settings } from "./config";
import { money, prettyDate, prettyDateTime, todayInSask, weekLabel } from "./pricing";
import { reviewLink } from "./reviews";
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

const td = 'style="padding:6px 10px;border-bottom:1px solid #e5e0d0"';
const tdR = 'style="padding:6px 10px;border-bottom:1px solid #e5e0d0;text-align:right"';

function cutRows(b: Booking) {
  const rows = b.cuts.map(
    (c) =>
      `<tr><td ${td}>${c.serviceDate ? `<b>${prettyDate(c.serviceDate, { weekday: "long", month: "long", year: "numeric" })}</b>` : `Week of ${weekLabel(c.date, { year: true })}`}</td>` +
      `<td ${tdR}>${c.priceTier === "prepaid" ? "Prepaid" : money(c.total)}</td></tr>`,
  );
  const credits = b.credits ?? 0;
  if (credits)
    rows.push(
      `<tr><td ${td}>${credits} prepaid cut${credits === 1 ? "" : "s"} - you pick ${credits === 1 ? "its week" : "their weeks"} later${b.prebooked ? " (any week after week 1)" : ""}</td><td ${tdR}>${b.creditValue ? money(b.creditValue * credits) : ""}</td></tr>`,
    );
  if (b.queued) rows.unshift(`<tr><td colspan="2" ${td}>Scheduled from week 2 once the regular season opens. We'll email you your week.</td></tr>`);
  return rows.join("");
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
  const customerBody = `<p>Hi ${esc(b.name)},</p>
<p>Your booking is <b>on hold for ${settings.holdHours} hours</b> (until ${prettyDateTime(b.holdExpiresAt!)}). To secure them, send an Interac e-transfer:</p>
<table style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #e5e0d0;margin:10px 0">
<tr><td style="padding:8px 10px">Send to</td><td style="padding:8px 10px"><b>${settings.etransferEmail}</b></td></tr>
<tr><td style="padding:8px 10px">Exact amount</td><td style="padding:8px 10px"><b>${money(b.total)}</b></td></tr>
<tr><td style="padding:8px 10px">Message</td><td style="padding:8px 10px"><b>${b.code}</b></td></tr>
<tr><td style="padding:8px 10px">Send from</td><td style="padding:8px 10px">${esc(b.email)} (the email you booked with)</td></tr></table>
<p>If the e-transfer isn't received within ${settings.holdHours} hours, your spot is released to other customers.</p>
<p>You book a <b>week</b>. Once we've planned the routes, we'll email you the exact day we're coming.</p>
<h3 style="color:#0f2a1a">Your cuts - house #${esc(b.houseNumberDisplay)}</h3>
<table style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #e5e0d0">${cutRows(b)}
<tr><td style="padding:8px 10px"><b>Total</b></td><td style="padding:8px 10px;text-align:right"><b>${money(b.total)}</b></td></tr></table>`;

  await Promise.all([
    send(
      b.email,
      `Action needed: send ${money(b.total)} to secure your ASRAN booking (${b.code})`,
      shell("Your booking is on hold", `${customerBody}<p><a href="${link}">View your booking</a></p>`),
      settings.etransferEmail,
    ),
    send(
      ownerEmail,
      `${b.plan === "prebook" ? "New pre-booking" : b.queued ? "New $55 booking (week 2 list)" : b.loyalty ? "New loyalty booking" : "New booking"}: #${b.houseNumberDisplay} - ${money(b.total)} - ${b.code}`,
      shell(
        "New booking - watch for e-transfer",
        `<p><b>${esc(b.name)}</b>${b.businessName ? ` (${esc(b.businessName)})` : ""} - house #${esc(b.houseNumberDisplay)} - ${esc(b.area)}<br>
${esc(b.email)} - ${esc(b.phone)}</p><p>Expected e-transfer: <b>${money(b.total)}</b> from <b>${esc(b.email)}</b>, message <b>${b.code}</b>.
${b.holdExpiresAt ? `Hold ends ${prettyDateTime(b.holdExpiresAt)}.` : ""}</p>
<table style="width:100%;border-collapse:collapse;background:#fff">${cutRows(b)}</table>
<p><a href="https://owner.asranlawn.com/admin">Open the owner dashboard</a></p>`,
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
<p>We'll email you the exact day once we've planned that week's routes. Please keep gates unlocked and pets inside on your cut day. If rain delays a cut, we'll move it to the next day and let you know.</p>
<p>Kinanâskomitin - thank you for supporting a local Indigenous-owned business.</p>`,
    ),
    settings.etransferEmail,
  );
}

function prepList(b: Booking) {
  return `<ul>
<li>Pick up toys, hoses, garbage and anything else on the lawn.</li>
<li>${b.dogs ? "<b>Please keep your dogs inside</b> while we're there." : "Keep pets inside while we're there."}</li>
<li>Unlock any gates we need to get through${b.access ? ` (your note: ${esc(b.access)})` : ""}.</li>
</ul>`;
}

/** Sent when the owner confirms a day's route. */
export async function sendDayConfirmed(b: Booking, date: string) {
  const isToday = date === todayInSask();
  const day = prettyDate(date, { weekday: "long", month: "long", year: "numeric" });
  const body = `<p>Hi ${esc(b.name)},</p>
<p><b>${isToday ? `We'll be there today, ${day}` : `Your lawn cut is booked for ${day}`}</b> (house #${esc(b.houseNumberDisplay)}).</p>
<p>To help us get it done quickly:</p>${prepList(b)}
<p>If rain stops us, we'll move you to the next day and email you. Need to change something? Reply to this email as soon as you can.</p>`;
  return send(b.email, isToday ? `We're cutting your lawn today (${day})` : `Your ASRAN cut day: ${day}`, shell(isToday ? "We'll be there today" : "Your cut day is set", body), ownerEmail);
}

/** Sent when a rain day slides the route. */
export async function sendRainMoved(b: Booking, date: string) {
  const day = prettyDate(date, { weekday: "long", month: "long", year: "numeric" });
  const body = `<p>Hi ${esc(b.name)},</p>
<p>Weather stopped us, so <b>your lawn cut has moved to ${day}</b> (house #${esc(b.houseNumberDisplay)}). Your cut is not lost.</p>${prepList(b)}
<p>Thank you for your patience.</p>`;
  return send(b.email, `Rain delay: your ASRAN cut moved to ${day}`, shell("Rain delay - new cut day", body), ownerEmail);
}

/** Sent when a prepaid cut is booked into a week (by the customer, the owner, or when the regular season opens). */
export async function sendWeekBooked(b: Booking, week: string, reason: "credit" | "season") {
  const left = b.credits ?? 0;
  const body = `<p>Hi ${esc(b.name)},</p>
<p>${reason === "season" ? "The regular season is open, and your first cut" : "Your prepaid cut"} is booked for the <b>week of ${weekLabel(week, { year: true })}</b> (house #${esc(b.houseNumberDisplay)}). Nothing to pay - it's already paid.</p>
<p>We'll email you the exact day once that week's routes are planned.</p>
${left ? `<p>You have <b>${left} prepaid cut${left === 1 ? "" : "s"}</b> left. Pick ${left === 1 ? "its week" : "their weeks"} any time: <a href="${siteUrl}/book/${b.code}">your booking page</a>.</p>` : ""}`;
  return send(b.email, `Booked: week of ${weekLabel(week)} (${b.code})`, shell("Your week is booked", body), ownerEmail);
}

/** Morning of: "We're on our way today." */
export async function sendOnTheWay(b: Booking, date: string) {
  const body = `<p>Hi ${esc(b.name)},</p>
<p><b>ASRAN is cutting your lawn today</b> (house #${esc(b.houseNumberDisplay)}). Please make sure the yard is clear, ${
    b.dogs ? "your dogs are inside" : "pets are inside"
  } and gates are unlocked.</p><p>Thank you for supporting a local, Indigenous-owned business.</p>`;
  return send(b.email, `We're cutting your lawn today`, shell("We're on our way today", body), ownerEmail);
}

/** Evening of the cut day: "How did we do?" with one-tap stars. */
export async function sendReviewRequest(b: Booking, date: string) {
  const star = (n: number) =>
    `<a href="${reviewLink(siteUrl, b.code, date, n)}" style="display:inline-block;margin:0 3px;padding:8px 10px;border-radius:8px;background:#f4ead0;color:#0f2a1a;text-decoration:none;font-size:18px;font-weight:700">${"&#9733;".repeat(n)}</a>`;
  const body = `<p>Hi ${esc(b.name)},</p>
<p>We cut your lawn today (house #${esc(b.houseNumberDisplay)}). <b>How did we do?</b> Tap a rating:</p>
<p style="text-align:center">${[5, 4, 3, 2, 1].map(star).join("<br>")}</p>
<p>It takes less than a minute, and you can add a comment. Your feedback helps us get better, and with your OK, we may share it on our website.</p>
<p>Thank you for supporting a local, Indigenous-owned business.</p>`;
  return send(b.email, "How did we do today?", shell("How did we do?", body), ownerEmail);
}
