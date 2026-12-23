import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // self-contained server output for self-hosted production deploys
  // (ZCode Sites / VPS). On Vercel we build the default target instead —
  // Vercel's own Build Output API handles everything.
  ...(process.env.VERCEL ? {} : { output: "standalone" as const }),
  // the IM preview gateway proxies this sandbox from *.space-z.ai hosts
  allowedDevOrigins: ["**.space-z.ai"],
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
