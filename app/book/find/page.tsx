"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export default function FindBooking() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    const clean = code.trim().toUpperCase().replace(/^ASR-?/, "ASR-");
    const res = await fetch(`/api/bookings/${encodeURIComponent(clean)}`);
    if (res.ok) router.push(`/book/${clean}`);
    else setError("We couldn't find that booking code. Check your email for the code (it looks like ASR-7K3PQ).");
  }
  return (
    <>
      <SiteHeader />
      <main id="main" className="book-shell">
        <div className="wrap" style={{ maxWidth: 520 }}>
          <div className="panel">
            <h1 style={{ fontSize: "2rem" }}>Check your booking</h1>
            <form onSubmit={go}>
              <div className="field">
                <label htmlFor="code">Booking code</label>
                <input id="code" type="text" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ASR-7K3PQ" autoCapitalize="characters" />
              </div>
              {error && <div className="form-error">{error}</div>}
              <button className="btn btn-gold" type="submit" style={{ marginTop: 12 }}>
                Find my booking
              </button>
            </form>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
