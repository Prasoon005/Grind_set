import type { NextConfig } from "next";

// Production: the browser calls /api on this site and it is forwarded to the backend
// (e.g. https://grindset-api.onrender.com), so the refresh cookie stays first-party.
const API_ORIGIN = process.env.API_ORIGIN?.replace(/\/+$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    return API_ORIGIN ? [{ source: "/api/:path*", destination: `${API_ORIGIN}/api/:path*` }] : [];
  },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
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
