"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const links = [
  { href: "/how-booking-works", label: "How it works" },
  { href: "/#pricing", label: "Prices" },
  { href: "/#area", label: "Service area" },
  { href: "/#about", label: "About us" },
  { href: "/#faq", label: "Questions" },
  { href: "/book/find", label: "My booking" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(
      window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    );
  }, []);
  return (
    <header className="site-header">
      <a className="skip" href="#main">Skip to content</a>
      <div className="wrap">
        <Link className="brand" href="/" onClick={() => setOpen(false)}>
          <img src="/asran-logo.jpg" alt="" width={46} height={46} />
          <span>
            ASRAN
            <small>Property Services</small>
          </span>
        </Link>
        {!installed && (
          <button
            className="get-app"
            type="button"
            onClick={() => {
              setOpen(false);
              window.dispatchEvent(new Event("asran:install"));
            }}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <rect x="6" y="2.5" width="12" height="19" rx="2.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M12 7v7M9 11.5 12 14.5 15 11.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Get the app
          </button>
        )}
        <button className="menu-toggle" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen((v) => !v)}>
          {open ? "Close" : "Menu"}
        </button>
        <nav id="site-nav" className={`nav${open ? " open" : ""}`} aria-label="Main">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)}>
              {l.label}
            </Link>
          ))}
          <Link className="btn btn-gold btn-sm" href="/book" onClick={() => setOpen(false)}>
            Pre-book now
          </Link>
        </nav>
      </div>
    </header>
  );
}
