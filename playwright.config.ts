import { defineConfig, devices } from "@playwright/test";
import fs from "node:fs";

// The app runs on its own port with its own library (.test-data), seeded fresh each run.
const PORT = 3210;
const chromium = "/opt/pw-browsers/chromium"; // where a cloud session keeps its browser, if there is one

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/seed.ts",
  timeout: 90_000,
  workers: 1,
  use: {
    ...devices["iPhone 15"],
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    launchOptions: fs.existsSync(chromium) ? { executablePath: chromium } : {},
  },
  projects: [{ name: "phone", use: { browserName: "chromium" } }],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    env: { READER_DATA_DIR: ".test-data", APP_TOKEN: "", BLOB_READ_WRITE_TOKEN: "" },
    timeout: 180_000,
    reuseExistingServer: false,
  },
});
