import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Let the dev server answer pages opened through a Cloudflare quick tunnel
  // (any *.trycloudflare.com link) and from phones on the café Wi-Fi.
  // Development only: production builds ignore this.
  allowedDevOrigins: ["*.trycloudflare.com", "192.168.0.4"],
  // Demo food photography until the café's own photos are added under /public
  images: {
    remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com" }],
  },
  // Staff tools are three separate panels: /waiter, /kitchen and /admin.
  async redirects() {
    return [{ source: "/customer", destination: "/admin/guest-preview", permanent: false }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
