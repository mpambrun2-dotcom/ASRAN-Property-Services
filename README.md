# ASRAN Property Services: asranlawn.com (v2)

Pre-booking website and booking calendar for the 2027 season.

## What it does
- Public site: home, pricing, services, about, booking terms/FAQ, contact.
- **Booking calendar:** customers pick cut days (colour-coded availability), add trim/blow add-ons, and hold their dates.
- **Pricing rules (editable in /admin → Settings):**
  - Pre-booking: the first 200 cuts, in the first 2 weeks of the season, are $40 (large yards $65, businesses $60).
  - Rest of the season: $55 (large yards $75, businesses $60).
  - Weeks open by themselves: when a week fills up, the next one goes on sale (`openWeeks` in `lib/bookings.ts`).
  - Add-ons: trimming $5, blowing $5 per cut.
- **Payment:** Interac e-transfer only. Unpaid bookings are held 6 hours, then released automatically.
- **Limits:** 200 pre-booking cuts and 20 cuts per day (both editable).
- **Owner dashboard (/admin):** e-transfer checklist, colour-coded calendar (worker colours: Ray gold, Cedrick teal when he's added), day route sheets (CSV), bookings list, settings.
- **Automation API:** `/api/automation/pending` and `/api/automation/confirm` (Bearer `AUTOMATION_TOKEN`) for the scheduled e-transfer checker. A booking is only confirmed when the amount matches exactly and the sender email or booking code matches.

## Environment variables (Vercel → Settings → Environment Variables)
See `.env.example`. Required for go-live: `ADMIN_PASSWORD`, `AUTOMATION_TOKEN`, and the Upstash Redis database (adds `KV_REST_API_URL` / `KV_REST_API_TOKEN`).
Already set from the old site: `RESEND_API_KEY`, `ASRAN_FROM_EMAIL`, `ASRAN_LEAD_NOTIFY_EMAIL`.

## Develop
```
npm install
npm run dev     # http://localhost:3000 (bookings saved to .data/ locally)
npm run build
```
