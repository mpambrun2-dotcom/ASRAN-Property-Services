import type { MetadataRoute } from "next";

/** Lets the owner dashboard install on Android as an app (Chrome: ⋮ → Install app). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ASRAN Owner Dashboard",
    short_name: "ASRAN",
    description: "Routes, bookings and the housing map for ASRAN Property Services.",
    start_url: "/admin",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0f2a1a",
    theme_color: "#0f2a1a",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/app-icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
