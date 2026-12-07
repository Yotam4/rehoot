import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Keep a visited screen for 30 s so switching tabs back and forth is instant. Freshness comes from
    // realtime: every board change calls router.refresh(), which clears this cache.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
