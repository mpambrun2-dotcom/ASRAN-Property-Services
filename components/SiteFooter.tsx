import Link from "next/link";
import { BUSINESS } from "@/lib/config";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div>
          <h4>ASRAN Property Services</h4>
          <p>Indigenous-owned lawn care serving {BUSINESS.serviceArea}. Building local jobs, one yard at a time.</p>
        </div>
        <div>
          <h4>Book</h4>
          <Link href="/book">Pre-book 2027 cuts</Link>
          <Link href="/book/find">Check a booking</Link>
          <Link href="/#pricing">Pricing</Link>
          <Link href="/#faq">Booking terms & FAQ</Link>
        </div>
        <div>
          <h4>Contact</h4>
          <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>
          <span>Onion Lake Cree Nation, SK</span>
        </div>
        <p className="legal">
          © {new Date().getFullYear()} ASRAN Property Services. Owned and operated by {BUSINESS.owner} Prices in Canadian dollars.
        </p>
      </div>
    </footer>
  );
}
