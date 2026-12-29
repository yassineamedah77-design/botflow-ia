import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against a production build, a dedicated PostgreSQL
 * database (rebuilt and seeded before the server starts) and the file email
 * transport, whose messages the tests read to follow real links.
 */

const PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = `http://localhost:${PORT}`;

export const E2E_OUTBOX_DIR = ".mail-outbox/e2e";

const serverEnv = {
  DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgres://sofia:sofia@localhost:5432/sofia_e2e",
  APP_URL: BASE_URL,
  APP_ENV: "test",
  EMAIL_TRANSPORT: "file",
  EMAIL_OUTBOX_DIR: E2E_OUTBOX_DIR,
  // Test-only key (32 zero-padded bytes); never used outside the E2E database.
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  SIGNUP_ENABLED: "true",
  TRUST_PROXY: "false",
  LOG_LEVEL: "warn",
  SHOW_DESIGN_SYSTEM: "true",
  // Fixed answers chosen by keywords: the tests never call a real model.
  AI_PROVIDER: "scripted",
  // Test-only values: they open the WhatsApp connection form. Nothing reaches Meta.
  META_APP_SECRET: "e2e-meta-app-secret-0123456789",
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: "e2e-verify-token-0123456789abcdef",
};

// The widget tests serve an establishment's website on a fake domain that loads
// widget.js from this local server. Chrome blocks a page of unknown origin from
// reaching localhost (Local Network Access); in production both sides are public.
const launchOptions = {
  args: ["--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessRespectPreflightResults"],
  // Machines that ship their own Chromium and cannot download Playwright's (Claude Code cloud sessions).
  executablePath: process.env.E2E_CHROMIUM_PATH || undefined,
};

const prepare = "tsx --conditions=react-server scripts/e2e-prepare.ts";
const start = `npx next start -p ${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: BASE_URL,
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], launchOptions }, testIgnore: /responsive\.spec\.ts/ },
    { name: "mobile", use: { ...devices["Pixel 7"], launchOptions }, testMatch: /responsive\.spec\.ts/ },
  ],
  webServer: {
    command: process.env.E2E_SKIP_BUILD ? `${prepare} && ${start}` : `${prepare} && npm run build && ${start}`,
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: false,
    timeout: 300_000,
    env: serverEnv,
    stdout: "ignore",
    stderr: "pipe",
  },
});
