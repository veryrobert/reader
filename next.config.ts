import type { NextConfig } from "next";

const config: NextConfig = {
  // Dev-only: allow https://reader.test (see ~/Sites/.local-dev)
  allowedDevOrigins: ["reader.test"],
  // defuddle and linkedom are bundled, not loaded from node_modules at runtime:
  // linkedom's CommonJS build requires css-select, which is ES-module only,
  // and that fails on Node runtimes without require(esm).
  serverExternalPackages: ["google-auth-library"],
  // Book covers come from Project Gutenberg and the Internet Archive at full size; Next resizes them to
  // what's on screen, as WebP, and the CDN keeps them.
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "www.gutenberg.org" },
      { protocol: "https", hostname: "archive.org" },
      { protocol: "https", hostname: "www.archive.org" },
    ],
    formats: ["image/webp"],
    imageSizes: [192, 256, 384, 512],
    deviceSizes: [640, 828, 1080],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
};

export default config;
