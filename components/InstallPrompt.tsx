"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * "Get the app" prompt for customers.
 * - Android (Chrome): one-tap Install button.
 * - iPhone/iPad: picture steps (Share -> Add to Home Screen -> Add), since Apple allows no install button.
 * - Facebook / Instagram / Messenger browsers: explains how to open in Safari/Chrome first.
 * Hidden on the owner dashboard, when already installed, and for 14 days after "Not now".
 * Anything can open it on demand with: window.dispatchEvent(new Event("asran:install")).
 */

type Mode = "android" | "ios" | "inapp" | "manual";
type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> };

const SNOOZE_KEY = "asran-install-snooze";
const SNOOZE_DAYS = 14;
const SHOW_DELAY_MS = 4000;

function snoozed() {
  try {
    return Date.now() < Number(localStorage.getItem(SNOOZE_KEY) || 0);
  } catch {
    return false;
  }
}
function snooze() {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 864e5));
  } catch {}
}

export function InstallPrompt() {
  const pathname = usePathname();
  const [mode, setMode] = useState<Mode | null>(null);
  const deferred = useRef<BIPEvent | null>(null);
  const env = useRef({ ios: false, ipad: false, inApp: false, installed: false });

  useEffect(() => {
    const ua = navigator.userAgent || "";
    const ipad = /ipad/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    env.current = {
      ipad,
      ios: ipad || /iphone|ipod/i.test(ua),
      inApp: /FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\//i.test(ua),
      installed:
        window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    };
    const e = env.current;
    const auto = !e.installed && !snoozed() && !location.pathname.startsWith("/admin");
    const timers: number[] = [];

    const onBIP = (ev: Event) => {
      ev.preventDefault();
      deferred.current = ev as BIPEvent;
      if (auto && !e.inApp) timers.push(window.setTimeout(() => setMode((m) => m ?? "android"), SHOW_DELAY_MS));
    };
    const onInstalled = () => {
      deferred.current = null;
      setMode(null);
    };
    const onAsk = () => {
      if (e.installed) return;
      setMode(e.inApp ? "inapp" : e.ios ? "ios" : deferred.current ? "android" : "manual");
    };

    window.addEventListener("beforeinstallprompt", onBIP);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("asran:install", onAsk);
    if (auto && (e.ios || e.inApp)) timers.push(window.setTimeout(() => setMode(e.inApp ? "inapp" : "ios"), SHOW_DELAY_MS));

    return () => {
      window.removeEventListener("beforeinstallprompt", onBIP);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("asran:install", onAsk);
      timers.forEach(clearTimeout);
    };
  }, []);

  if (!mode || pathname?.startsWith("/admin")) return null;

  const close = () => {
    snooze();
    setMode(null);
  };
  const install = async () => {
    const d = deferred.current;
    if (!d) return;
    await d.prompt();
    await d.userChoice.catch(() => null);
    deferred.current = null;
    setMode(null);
  };

  return (
    <div className="iap" role="dialog" aria-live="polite" aria-label="Get the ASRAN app">
      <button className="iap-x" type="button" aria-label="Close" onClick={close}>
        ×
      </button>
      <img className="iap-icon" src="/app-icon-192.png" alt="" width={48} height={48} />

      {mode === "android" && (
        <>
          <p className="iap-title">Get the ASRAN app</p>
          <p className="iap-text">Book and check your lawn cuts right from your home screen. Free, and it takes 2 seconds.</p>
          <div className="iap-actions">
            <button className="iap-link" type="button" onClick={close}>
              Not now
            </button>
            <button className="btn btn-gold btn-sm" type="button" onClick={install}>
              Install
            </button>
          </div>
        </>
      )}

      {mode === "ios" && (
        <>
          <p className="iap-title">Get the ASRAN app</p>
          <ol className="iap-steps">
            <li>
              <span className="iap-num">1</span>
              <span>
                Tap the <b>Share</b> button <ShareIcon />
                <small>On newer iPhones, tap the <b>•••</b> button first, then Share.</small>
              </span>
            </li>
            <li>
              <span className="iap-num">2</span>
              <span>
                Scroll down and tap <b>Add to Home Screen</b> <AddIcon />
              </span>
            </li>
            <li>
              <span className="iap-num">3</span>
              <span>
                Tap <b>Add</b>. The ASRAN icon shows up on your home screen.
              </span>
            </li>
          </ol>
          <div className="iap-actions">
            <button className="iap-link" type="button" onClick={close}>
              Not now
            </button>
          </div>
          {!env.current.ipad && <div className="iap-arrow" aria-hidden="true" />}
        </>
      )}

      {mode === "inapp" && (
        <>
          <p className="iap-title">Open in your browser to get the app</p>
          <p className="iap-text">
            Tap the <b>•••</b> menu at the top and choose <b>Open in browser</b> (Safari or Chrome). Then you can add the ASRAN app to your home screen.
          </p>
          <div className="iap-actions">
            <button className="iap-link" type="button" onClick={close}>
              Got it
            </button>
          </div>
        </>
      )}

      {mode === "manual" && (
        <>
          <p className="iap-title">Get the ASRAN app</p>
          <p className="iap-text">
            Open your browser menu (<b>⋮</b>) and tap <b>Install app</b> or <b>Add to Home screen</b>.
          </p>
          <div className="iap-actions">
            <button className="iap-link" type="button" onClick={close}>
              Got it
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/** Footer/menu link that opens the prompt. */
export function InstallAppLink({ className }: { className?: string }) {
  return (
    <a
      href="#"
      className={className}
      onClick={(e) => {
        e.preventDefault();
        window.dispatchEvent(new Event("asran:install"));
      }}
    >
      Get the app
    </a>
  );
}

function ShareIcon() {
  return (
    <svg className="iap-ico" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
function AddIcon() {
  return (
    <svg className="iap-ico" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 8v8M8 12h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
