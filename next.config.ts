import type { NextConfig } from "next";

const config: NextConfig = {
  // Dev-only: allow https://reader.test (see ~/Sites/.local-dev)
  allowedDevOrigins: ["reader.test"],
  serverExternalPackages: ["linkedom", "defuddle", "google-auth-library"],
};

export default config;
