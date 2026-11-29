import fs from "fs";
import path from "path";
import type { NextConfig } from "next";

// Drop a file at public/logo.svg (or .png) to show it in the app header
// instead of the built-in mark. Detected at build time.
const logo = ["logo.svg", "logo.png"].find((name) => fs.existsSync(path.join(process.cwd(), "public", name)));

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (see Dockerfile).
  output: "standalone",
  serverExternalPackages: ["@prisma/client"],
  env: { NEXT_PUBLIC_LOGO_PATH: logo ? `/${logo}` : "" },
  // Browser security headers for every page and API response. HSTS only
  // takes effect when the site is opened over HTTPS.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
          { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
        ],
      },
    ];
  },
};

export default nextConfig;
