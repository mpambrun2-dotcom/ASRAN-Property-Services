"use client";

import Link from "next/link";
import { useState } from "react";

const links = [
  { href: "/#how", label: "How it works" },
  { href: "/#pricing", label: "Prices" },
  { href: "/#area", label: "Service area" },
  { href: "/#about", label: "About us" },
  { href: "/#faq", label: "Questions" },
  { href: "/book/find", label: "My booking" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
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
