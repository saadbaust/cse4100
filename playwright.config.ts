import { defineConfig, devices } from "@playwright/test";

const situations = { missing: 3100, ready: 3101, broken: 3102, preview: 3103, setup: 3104, recover: 3105, manage: 3106, register: 3107, forms: 3108, journey: 3109, moved: 3110, emails: 3111 };

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: { ...devices["Desktop Chrome"], actionTimeout: 10_000 },
  projects: Object.entries(situations).map(([name, port]) => ({
    name,
    testMatch: `${name}.spec.ts`,
    use: { baseURL: `http://localhost:${port}` },
  })),
  webServer: Object.entries(situations).map(([name, port]) => ({
    command: `node tests/e2e/server.ts ${name} ${port}`,
    url: `http://localhost:${port}/placeholder/logo.svg`,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
  })),
});
