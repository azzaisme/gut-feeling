import { defineConfig, devices } from '@playwright/test';

// Release smoke (spec §16, §19): runs against the *production* ZIP — `Gut_Feeling_itch.zip` is
// extracted into a temporary directory and served by a plain static HTTP server
// (scripts/serve-zip.mjs), as itch.io serves an HTML upload. No test bridge exists in this build.
// `npm run test:release` builds, zips and runs it. Firefox is added with RELEASE_FIREFOX=1 when its
// Playwright build is installed (`npx playwright install firefox`).
const firefox = process.env.RELEASE_FIREFOX === '1';

export default defineConfig({
  testDir: 'e2e-release',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-release' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4180',
    trace: 'off',
    viewport: { width: 1280, height: 720 },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } } },
    // Headless Firefox on a GPU-less runner creates no WebGL context; CI runs it headed under Xvfb
    // (RELEASE_FIREFOX_HEADED=1, Mesa software GL) with WebGL forced on.
    ...(firefox ? [{ name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 720 }, headless: process.env.RELEASE_FIREFOX_HEADED !== '1', launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true, 'webgl.disabled': false, 'webgl.enable-webgl2': true } } } }] : []),
  ],
  webServer: {
    command: 'node scripts/serve-zip.mjs --port 4180',
    url: 'http://127.0.0.1:4180/',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
