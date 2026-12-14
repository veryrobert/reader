import type { NextConfig } from "next";

const config: NextConfig = {
  // Dev-only: allow https://reader.test (see ~/Sites/.local-dev)
  allowedDevOrigins: ["reader.test"],
  // defuddle and linkedom are bundled, not loaded from node_modules at runtime:
  // linkedom's CommonJS build requires css-select, which is ES-module only,
  // and that fails on Node runtimes without require(esm).
  serverExternalPackages: ["google-auth-library"],
};

export default config;
