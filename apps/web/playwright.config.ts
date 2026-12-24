import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: Boolean(process.env.CI),
  use: {
    ...devices["Pixel 7"],
    // The narrowest screen that the spec promises to support.
    viewport: { width: 360, height: 640 },
    baseURL: `http://127.0.0.1:${PORT}`,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  // Tests the production build, served by the real server. Run a build first.
  webServer: {
    command: "npm start",
    cwd: "../..",
    env: {
      PORT: String(PORT),
      DATABASE_URL: ":memory:",
      // Lets each person in a test have their own address, so that the
      // limits for each address do not add up over the whole run.
      CLIENT_IP_HEADER: "x-test-client-ip",
    },
    url: `http://127.0.0.1:${PORT}/health`,
  },
  // The server pairs whoever is waiting, so parallel tests would mix.
  workers: 1,
});
