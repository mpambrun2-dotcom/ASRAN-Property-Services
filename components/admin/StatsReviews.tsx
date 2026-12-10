"use client";

import { useEffect, useState } from "react";
import { prettyDate } from "@/lib/pricing";
import type { DayStats, Review } from "@/lib/store";

/* ---------------- Website stats ---------------- */

type StatsData = { days: DayStats[]; visitors30: number; visitors7: number };

export function StatsView() {
  const [d, setD] = useState<StatsData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/admin/stats", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setD)
      .catch(() => setErr("Couldn't load the stats."));
  }, []);
  if (err) return <div className="banner warn">{err}</div>;
  if (!d) return <p className="note">Loading...</p>;
  const sum = (k: keyof Omit<DayStats, "date">, n = 30) => d.days.slice(-n).reduce((s, x) => s + x[k], 0);
  const today = d.days[d.days.length - 1];
  const max = Math.max(1, ...d.days.map((x) => x.visitors));
  return (
    <>
      <div className="stats">
        <div className="stat">
          <b>{today.visitors}</b>
          <span>Visitors today</span>
        </div>
        <div className="stat">
          <b>{d.visitors7}</b>
          <span>Visitors, last 7 days</span>
        </div>
        <div className="stat">
          <b>{d.visitors30}</b>
          <span>Visitors, last 30 days</span>
        </div>
        <div className="stat">
          <b>{sum("installs")}</b>
          <span>App installs, 30 days</span>
        </div>
        <div className="stat">
          <b>{sum("appOpens")}</b>
          <span>Times the app was opened, 30 days</span>
        </div>
      </div>
      <h2 style={{ fontSize: "1.3rem" }}>Visitors per day</h2>
      <div className="panel" style={{ padding: 16 }}>
        <div role="img" aria-label="Visitors per day, last 30 days" style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 160 }}>
          {d.days.map((x) => (
            <div key={x.date} title={`${prettyDate(x.date)}: ${x.visitors} visitors, ${x.views} page views`} style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", height: "100%" }}>
              <div style={{ height: `${(x.visitors / max) * 100}%`, minHeight: x.visitors ? 3 : 0, background: "var(--forest)", borderRadius: "3px 3px 0 0" }} />
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem", color: "var(--ink-2)", marginTop: 6 }}>
          <span>{prettyDate(d.days[0].date)}</span>
          <span>Today</span>
        </div>
      </div>
      <table className="table" style={{ marginTop: 18 }}>
        <thead>
          <tr>
            <th>Day</th>
            <th>Visitors</th>
            <th>Page views</th>
            <th>App installs</th>
            <th>App opens</th>
          </tr>
        </thead>
        <tbody>
          {[...d.days].reverse().slice(0, 14).map((x) => (
            <tr key={x.date}>
              <td>{prettyDate(x.date, { weekday: "short" })}</td>
              <td>{x.visitors}</td>
              <td>{x.views}</td>
              <td>{x.installs}</td>
              <td>{x.appOpens}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">
        A visitor is one phone or computer on one day. No cookies are used. App installs are counted on Android (iPhones don&apos;t report installs), and app opens count every
        time someone opens the ASRAN app from their home screen, on any phone. Counting started when this was added, so earlier days show 0.
      </p>
    </>
  );
}

/* ---------------- Customer reviews ---------------- */

export function ReviewsView() {
  const [list, setList] = useState<Review[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  async function load() {
    const r = await fetch("/api/admin/reviews", { cache: "no-store" });
    if (r.ok) setList(((await r.json()) as { reviews: Review[] }).reviews);
  }
  useEffect(() => {
    load();
  }, []);
  async function feature(r: Review, featured: boolean) {
    setBusy(r.id);
    const res = await fetch("/api/admin/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, featured }) });
    if (!res.ok) alert(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "That didn't work.");
    await load();
    setBusy(null);
  }
  if (!list) return <p className="note">Loading...</p>;
  const avg = list.length ? (list.reduce((s, r) => s + r.rating, 0) / list.length).toFixed(1) : "-";
  const shown = list.filter((r) => r.featured).length;
  return (
    <>
      <div className="stats">
        <div className="stat">
          <b>{list.length}</b>
          <span>Reviews</span>
        </div>
        <div className="stat">
          <b>{avg}</b>
          <span>Average stars</span>
        </div>
        <div className="stat">
          <b>{list.filter((r) => r.rating <= 3).length}</b>
          <span>3 stars or less</span>
        </div>
        <div className="stat">
          <b>{shown}</b>
          <span>On the website (up to 6 newest show)</span>
        </div>
      </div>
      <p className="note">
        Customers get a &ldquo;How did we do?&rdquo; email at 6 PM on the day we cut their lawn (not if it was marked &ldquo;couldn&apos;t cut&rdquo;). Reviews of 3 stars or less also
        alert your phone. Only reviews the customer allowed us to share can go on the website.
      </p>
      {list.length === 0 ? (
        <p className="empty">No reviews yet.</p>
      ) : (
        <div className="review-grid">
          {list.map((r) => (
            <figure className="review-card" key={r.id} style={r.rating <= 3 ? { borderColor: "var(--full)" } : undefined}>
              <div className="rs" role="img" aria-label={`${r.rating} out of 5 stars`}>
                {"★".repeat(r.rating)}
                <span style={{ color: "#d9d6c8" }}>{"★".repeat(5 - r.rating)}</span>
              </div>
              {r.comment ? <blockquote>&ldquo;{r.comment}&rdquo;</blockquote> : <p className="note">No comment.</p>}
              <figcaption>
                {r.firstName}
                {r.area ? `, ${r.area}` : ""} · cut {prettyDate(r.serviceDate)} · {r.code}
              </figcaption>
              <div style={{ marginTop: 10 }}>
                {!r.publicOk ? (
                  <span className="badge grey">Private: not OK to share</span>
                ) : r.featured ? (
                  <button className="btn btn-line btn-sm" disabled={busy === r.id} onClick={() => feature(r, false)}>
                    On website · Remove
                  </button>
                ) : (
                  <button className="btn btn-gold btn-sm" disabled={busy === r.id} onClick={() => feature(r, true)}>
                    Show on website
                  </button>
                )}
              </div>
            </figure>
          ))}
        </div>
      )}
    </>
  );
}
