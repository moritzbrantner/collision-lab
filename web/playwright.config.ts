import { defineConfig, devices } from "@playwright/test";

const port = process.env.PORT ?? "4186";
// The Pages build has a base path, the local build does not. See next.config.ts.
const url = `http://localhost:${port}${process.env.GITHUB_ACTIONS === "true" ? "/collision-lab/" : "/"}`;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: Boolean(process.env.CI),
  // The arena and terrain tests advance the simulation by frames, so they must not share the CPU.
  workers: 1,
  reporter: process.env.CI ? "line" : "list",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: { baseURL: url, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    {
      name: "desktop",
      testIgnore: "journeys.spec.ts",
      use: { ...devices["Desktop Chrome"], channel: "chromium" },
    },
    {
      name: "phone",
      testMatch: "site.spec.ts",
      use: { ...devices["Pixel 7"], channel: "chromium" },
    },
    {
      name: "journeys",
      testMatch: "journeys.spec.ts",
      use: { ...devices["Desktop Chrome"], channel: "chromium" },
    },
    {
      name: "journeys-phone",
      testMatch: "journeys.spec.ts",
      use: { ...devices["Pixel 7"], channel: "chromium" },
    },
  ],
  webServer: {
    command: "bun run preview",
    env: { PORT: port },
    url,
    reuseExistingServer: false,
  },
});
