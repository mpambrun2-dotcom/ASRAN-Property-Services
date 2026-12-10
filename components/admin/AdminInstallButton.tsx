"use client";

import { useEffect, useRef, useState } from "react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };

/** Floating "Install dashboard app" button for the owner (Android/Chrome). Hidden inside the installed app. */
export function AdminInstallButton() {
  const deferred = useRef<BIPEvent | null>(null);
  const [state, setState] = useState<"hidden" | "ready" | "help">("hidden");

  useEffect(() => {
    const installed =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (installed) return;
    const onBIP = (e: Event) => {
      e.preventDefault();
      deferred.current = e as BIPEvent;
      setState("ready");
    };
    const onInstalled = () => setState("hidden");
    window.addEventListener("beforeinstallprompt", onBIP);
    window.addEventListener("appinstalled", onInstalled);
    // If Chrome hasn't offered an install after a few seconds, show manual steps instead.
    const t = window.setTimeout(() => setState((s) => (s === "hidden" ? "help" : s)), 3500);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBIP);
      window.removeEventListener("appinstalled", onInstalled);
      clearTimeout(t);
    };
  }, []);

  if (state === "hidden") return null;

  return (
    <div className="admin-install">
      {state === "ready" ? (
        <button
          className="btn btn-gold btn-sm"
          type="button"
          onClick={async () => {
            const d = deferred.current;
            if (!d) return;
            await d.prompt();
            await d.userChoice.catch(() => null);
            deferred.current = null;
            setState("hidden");
          }}
        >
          Install dashboard app
        </button>
      ) : (
        <details>
          <summary>Install dashboard app</summary>
          <p>
            In Chrome, tap <b>⋮</b> (top right) and choose <b>Add to home screen</b>, then <b>Install</b>.
          </p>
          <p>
            If Chrome says <b>Open in app</b> instead, the dashboard is already installed. Look for the <b>ASRAN Owner</b> icon, or long-press the old ASRAN
            icon, remove it, and try again here.
          </p>
        </details>
      )}
    </div>
  );
}
