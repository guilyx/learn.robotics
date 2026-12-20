import type { NextConfig } from "next";

const config: NextConfig = {
  // Lets a second dev server run side by side (NEXT_DIST_DIR=.next-2 npx next dev -p 3200).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Lesson MDX is read from disk at build time (all lesson pages are static).
  outputFileTracingIncludes: {
    "/learn/[chapter]/[lesson]": ["./content/**/*"],
    "/**": ["./drizzle/**/*"],
  },
  poweredByHeader: false,
  // Native/wasm database drivers load at runtime, not bundled.
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
};

export default config;
