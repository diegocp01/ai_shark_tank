import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// The real server runs the deterministic scripted engine, so e2e tests hit it
// directly. Stats go to a temp file so test runs never touch data/.
const PORT = Number(process.env.E2E_PORT || 5055);
const baseURL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./tests/e2e",
  // Software WebGL is slow; full episodes plus the rigged-model test need headroom.
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: true,
  // Cold software compiles occupy all CPU cores. Avoid making several
  // independent browsers compete for the same resources during startup.
  workers: process.env.PLAYWRIGHT_GPU === "1" ? 3 : 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "node server.js",
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      PORT: String(PORT),
      AI_SHARK_TANK_MODE: "mock",
      AI_SHARK_TANK_TESTING: "1",
      AI_SHARK_TANK_STATS_PATH: path.join(os.tmpdir(), `ai-shark-tank-e2e-${PORT}.json`),
    },
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
        viewport: { width: 1440, height: 900 },
        // Keep WebGL on SwiftShader without forcing page compositing and
        // all two-dimensional canvas work onto the same software renderer.
        launchOptions: { args: process.env.PLAYWRIGHT_GPU === "1" ? [] : ["--use-angle=swiftshader-webgl", "--enable-unsafe-swiftshader"] },
      },
    },
  ],
});
