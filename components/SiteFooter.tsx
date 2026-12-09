import Link from "next/link";
import { BUSINESS } from "@/lib/config";
import { InstallAppLink } from "@/components/InstallPrompt";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="foot-brand">
          <img src="/asran-logo.jpg" alt="ASRAN Property Services logo" width={68} height={70} />
          <div>
            <h4>ASRAN Property Services</h4>
            <p>Indigenous-owned lawn care for {BUSINESS.serviceArea}, building local jobs one yard at a time.</p>
          </div>
        </div>
        <div>
          <h4>Booking</h4>
          <Link href="/book">Pre-book 2027 cuts</Link>
          <Link href="/book/find">Check a booking</Link>
          <Link href="/#pricing">Prices</Link>
          <Link href="/#faq">Booking terms</Link>
          <InstallAppLink />
        </div>
        <div>
          <h4>Contact</h4>
          <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>
          <span>Onion Lake Cree Nation, Saskatchewan</span>
        </div>
        <p className="legal">
          © {new Date().getFullYear()} ASRAN Property Services, owned and operated by {BUSINESS.owner} All prices in Canadian dollars.
        </p>
      </div>
    </footer>
  );
}
