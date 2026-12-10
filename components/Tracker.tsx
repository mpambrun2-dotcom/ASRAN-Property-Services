"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

function send(e: "view" | "install" | "app") {
  const body = JSON.stringify({ e });
  try {
    if (navigator.sendBeacon?.("/api/track", new Blob([body], { type: "application/json" }))) return;
  } catch {
    /* fall through */
  }
  fetch("/api/track", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
}

/** Counts page views, app installs and app opens for the owner's stats. No cookies. Skips the owner dashboard. */
export function Tracker() {
  const path = usePathname();
  useEffect(() => {
    if (!path || path.startsWith("/admin")) return;
    send("view");
  }, [path]);
  useEffect(() => {
    if (location.pathname.startsWith("/admin")) return;
    const onInstalled = () => send("install");
    window.addEventListener("appinstalled", onInstalled);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    try {
      if (standalone && !sessionStorage.getItem("asran-app-open")) {
        sessionStorage.setItem("asran-app-open", "1");
        send("app");
      }
    } catch {
      if (standalone) send("app");
    }
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);
  return null;
}
