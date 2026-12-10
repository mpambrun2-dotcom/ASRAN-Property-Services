import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The owner dashboard lives on its own address so it can be installed as a separate app
  // from the customer app (Android won't install two apps on one address).
  async redirects() {
    return [
      { source: "/admin", has: [{ type: "host", value: "(www\\.)?asranlawn\\.com" }], destination: "https://owner.asranlawn.com/admin", permanent: false },
      { source: "/", has: [{ type: "host", value: "owner\\.asranlawn\\.com" }], destination: "/admin", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
};

export default nextConfig;
