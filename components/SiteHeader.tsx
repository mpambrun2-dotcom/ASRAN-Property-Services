"use client";

import Link from "next/link";
import { useState } from "react";

const links = [
  { href: "/#pricing", label: "Pricing" },
  { href: "/#how", label: "How it works" },
  { href: "/#about", label: "About" },
  { href: "/#faq", label: "FAQ" },
  { href: "/#contact", label: "Contact" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  return (
    <header className="site-header">
      <a className="skip" href="#main">Skip to content</a>
      <div className="wrap">
        <Link className="brand" href="/" onClick={() => setOpen(false)}>
          <img src="/asran-logo.jpg" alt="" width={44} height={44} />
          <span>
            ASRAN
            <small>PROPERTY SERVICES</small>
          </span>
        </Link>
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
            Pre-book 2027
          </Link>
        </nav>
      </div>
    </header>
  );
}
