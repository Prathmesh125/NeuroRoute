import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function createNextConfig(phase: string): NextConfig {
  return {
    reactStrictMode: true,
    output: "standalone",
    // Keep dev server build cache isolated from `next build` so production checks never corrupt live HMR chunks
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
    async redirects() {
      return [
        {
          source: "/",
          destination: "/playground",
          permanent: false,
        },
      ];
    },
    async rewrites() {
      return [
        {
          source: "/api/v1/:path*",
          destination: "http://localhost:8000/api/v1/:path*",
        },
      ];
    },
  };
}
