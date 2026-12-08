import path from 'node:path';
import { playwright } from '@vitest/browser-playwright';
import { configDefaults, defineConfig } from 'vitest/config';

// The visual tests: one component at a time in a real browser, compared with a screenshot (npm run test:visual).
const VISUAL_TESTS = 'web/src/**/*.visual.test.tsx';

export default defineConfig({
  test: {
    // Coverage is the unit tests' alone: `npm run test:coverage` runs only that project.
    coverage: {
      provider: 'v8',
      include: ['web/src/**/*.{ts,tsx}'],
      exclude: ['web/src/**/*.test.{ts,tsx}', 'web/src/test/**', 'web/src/types.ts'],
      reporter: ['text-summary', 'lcov', 'json-summary'],
      reportsDirectory: './coverage',
      thresholds: {
        lines: 97,
        statements: 96,
        functions: 93,
        branches: 92
      }
    },
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'jsdom',
          // One jsdom per worker instead of one per test file (creating them was half the run's time), with each file
          // still in a context of its own.
          pool: 'vmThreads',
          setupFiles: ['./web/src/test/setup.ts'],
          // The kiosk's name, which a Pi's first boot keeps on /data (server/src/kiosk-name.ts).
          env: { KIOSK_NAME_FILE: 'server/src/test-fixtures/kiosk-name' },
          include: ['web/src/**/*.test.{ts,tsx}', 'server/**/*.test.ts', 'shared/**/*.test.ts', 'scripts/**/*.test.ts'],
          exclude: [...configDefaults.exclude, VISUAL_TESTS],
          restoreMocks: true
        }
      },
      {
        // The app's own Vite config, so the components get its CSS (index.css, through Tailwind) and fonts.
        extends: './web/vite.config.ts',
        test: {
          name: 'visual',
          include: [VISUAL_TESTS],
          setupFiles: ['./web/src/test/visualSetup.ts'],
          restoreMocks: true,
          browser: {
            enabled: true,
            headless: true,
            // The 10.1 inch kiosk screen.
            viewport: { width: 1280, height: 800 },
            provider: playwright({
              // As the e2e tests (e2e/playwright.config.ts): CI uses the Chrome preinstalled on ubuntu-latest; locally
              // Playwright's own Chromium is used, or the binary in E2E_BROWSER_PATH.
              launchOptions: process.env['CI']
                ? { channel: 'chrome' }
                : { ...(process.env['E2E_BROWSER_PATH'] && { executablePath: process.env['E2E_BROWSER_PATH'] }) },
              // The app honours reduced motion, so nothing is caught halfway through a transition.
              contextOptions: { reducedMotion: 'reduce' }
            }),
            instances: [{ browser: 'chromium' }],
            expect: {
              toMatchScreenshot: {
                // As much difference as the e2e screenshots allowed.
                comparatorName: 'pixelmatch',
                comparatorOptions: { allowedMismatchedPixelRatio: 0.002 },
                // One reference per screenshot in __screenshots__ beside its test, not one per browser and OS: like the
                // e2e baselines they are only compared in CI's Chrome. The actual and diff images of a failed comparison,
                // and the new image of a missing reference, go to .vitest/attachments as <name>-actual.png, -diff.png
                // and -reference.png, beside a failed test's screenshot of the page (in failure-screenshots).
                resolveScreenshotPath: ({ root, testFileDirectory, screenshotDirectory, testFileName, arg, ext }) =>
                  path.join(root, testFileDirectory, screenshotDirectory, testFileName, `${arg}${ext}`),
                resolveDiffPath: ({ root, attachmentsDir, testFileDirectory, testFileName, arg, ext }) =>
                  path.join(root, attachmentsDir, testFileDirectory, testFileName, `${arg}${ext}`)
              }
            }
          }
        }
      }
    ]
  }
});
