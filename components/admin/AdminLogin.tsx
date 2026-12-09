"use client";

import { useState } from "react";

export function AdminLogin({ configured }: { configured: boolean }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
    setBusy(false);
    if (res.ok) window.location.reload();
    else setError(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Sign-in failed.");
  }
  return (
    <div className="admin">
      <form className="login-card" onSubmit={submit}>
        <img src="/asran-logo.jpg" alt="ASRAN Property Services" />
        <h1 style={{ fontSize: "1.6rem", textAlign: "center" }}>Owner dashboard</h1>
        {!configured && <div className="banner warn">The admin password hasn't been set yet. Add ADMIN_PASSWORD in Vercel → Settings → Environment Variables.</div>}
        <div className="field">
          <label htmlFor="pw">Password</label>
          <input id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <div className="form-error">{error}</div>}
        <button className="btn btn-gold" style={{ width: "100%", marginTop: 12 }} disabled={busy || !configured}>
          {busy ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </div>
  );
}
