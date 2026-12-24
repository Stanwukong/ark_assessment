import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cacheComponents is left off: every page is per-user, so there is little to cache.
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
