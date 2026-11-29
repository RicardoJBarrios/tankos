import { defineConfig, devices } from '@playwright/test';
import { nxE2EPreset } from '@nx/playwright/preset';
import { getReadyUrl, workspaceRoot } from '@nx/devkit';

const isCI = !!process.env['CI'];
// CI must never run authentication tests against a non-emulated Firebase project.
if (isCI) process.env['FIREBASE_EMULATORS'] = 'true';
const useFirebaseEmulators = process.env['FIREBASE_EMULATORS'] === 'true';
if (useFirebaseEmulators && process.env['BASE_URL']) {
  throw new Error('BASE_URL is not permitted for Firebase emulator E2E tests.');
}
// getReadyUrl moves the address to the port the dev server task reported.
const baseURL = process.env['BASE_URL'] || getReadyUrl('http://localhost:4200');

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
// import 'dotenv/config';

/**
 * See https://playwright.dev/docs/test-configuration.
 *
 * Generated as a .mts file so Node forces ESM regardless of workspace
 * `type`. Playwright routes `.mts` through its ESM loader (dynamic import,
 * bypassing the pirates CJS-compile path), and Nx's native TS strip loads
 * `.mts` directly. Playwright's configLoader auto-discovers
 * `playwright.config.mts` via its extension list
 * (.ts/.js/.mts/.mjs/.cts/.cjs).
 */
export default defineConfig({
  ...nxE2EPreset(import.meta.dirname, { testDir: './src' }),
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    baseURL,
    ...(useFirebaseEmulators ? { serviceWorkers: 'block' as const } : {}),
    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
  },
  webServer: [
    ...(useFirebaseEmulators
      ? [
          {
            command: 'pnpm nx run tankos:firebase-emulators',
            url: 'http://127.0.0.1:4000',
            reuseExistingServer: false,
            gracefulShutdown: { signal: 'SIGINT' as const, timeout: 10_000 },
            timeout: 180_000,
            cwd: workspaceRoot,
          },
        ]
      : []),
    {
      command: useFirebaseEmulators
        ? 'pnpm exec nx run tankos:serve:development'
        : 'pnpm exec nx run tankos:serve',
      url: getReadyUrl('http://localhost:4200'),
      reuseExistingServer: !useFirebaseEmulators,
      cwd: workspaceRoot,
    },
  ],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },

    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },

    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },

    // Uncomment for mobile browsers support
    /* {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
    },
    {
      name: 'Mobile Safari',
      use: { ...devices['iPhone 12'] },
    }, */

    // Uncomment for branded browsers
    /* {
      name: 'Microsoft Edge',
      use: { ...devices['Desktop Edge'], channel: 'msedge' },
    },
    {
      name: 'Google Chrome',
      use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    } */
  ],
});
