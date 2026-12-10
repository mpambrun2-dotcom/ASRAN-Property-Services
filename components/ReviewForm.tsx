"use client";

import { useState } from "react";

export function ReviewForm({ code, date, token, firstName, initialRating }: { code: string; date: string; token: string; firstName: string; initialRating: number }) {
  const [rating, setRating] = useState(initialRating >= 1 && initialRating <= 5 ? initialRating : 0);
  const [comment, setComment] = useState("");
  const [publicOk, setPublicOk] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!rating) return setError("Please choose 1 to 5 stars.");
    setState("saving");
    setError(null);
    const res = await fetch("/api/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, d: date, t: token, rating, comment, publicOk }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error ?? "Couldn't save your review. Please try again.");
      setState("idle");
    } else setState("done");
  }

  if (state === "done")
    return (
      <div className="callout ok">
        <b>Thank you{firstName ? `, ${firstName}` : ""}!</b> Your feedback helps us do better every week.
      </div>
    );

  return (
    <div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: "0 0 16px" }}>
        <legend className="label">Your rating</legend>
        <div className="stars" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n === 1 ? "" : "s"}`} className={`star${n <= rating ? " on" : ""}`} onClick={() => setRating(n)}>
              <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
                <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" />
              </svg>
            </button>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="comment">Tell us more (optional)</label>
        <textarea id="comment" rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What did we do well? What could we do better?" />
      </div>
      <label className="agree">
        <input type="checkbox" checked={publicOk} onChange={(e) => setPublicOk(e.target.checked)} />
        <span>You can share my review on the ASRAN website with my first name{firstName ? ` (${firstName})` : ""} and area.</span>
      </label>
      {error && <div className="form-error">{error}</div>}
      <button className="btn btn-gold" type="button" disabled={state === "saving"} onClick={submit} style={{ marginTop: 12 }}>
        {state === "saving" ? "Sending..." : "Send my review"}
      </button>
    </div>
  );
}
