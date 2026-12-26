import { defineConfig, devices } from '@playwright/test';

/** The pin specs: rendered text, screenshots and control states. */
const PINS = /(visual|states)\.spec\.ts/;

/**
 * What earns a failed test one more attempt in CI: the browser or the worker died. An assertion, a screenshot
 * mismatch and a timeout are never repeated.
 */
const CRASHED = /Target crashed|Page crashed|browser has been closed\nBrowser logs:|worker process exited unexpectedly/;

export default defineConfig({
    testDir: 'test/e2e',
    // no path aliases: what a spec imports from the app reaches the built kit, not its Vue sources
    tsconfig: './tsconfig.build.json',
    fullyParallel: false,
    workers: 1,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? [{ count: 0 }, { count: 1, condition: CRASHED }] : 0,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    use: {
        baseURL: 'http://127.0.0.1:4174/ui/',
        trace: 'retain-on-failure',
    },
    // text and style pins hold on every platform; a screenshot is per platform (the baselines are Linux's: CI, the Playwright image)
    snapshotPathTemplate: '{testDir}/__snapshots__/{testFilePath}/{arg}{ext}',
    updateSnapshots: process.env.CI ? 'none' : 'missing',
    expect: {
        toHaveScreenshot: {
            pathTemplate: '{testDir}/__snapshots__/{testFilePath}/{arg}-{platform}{ext}',
            maxDiffPixels: 0,
            animations: 'disabled',
            caret: 'hide',
        },
    },
    projects: [
        // the pins run first, against a fresh demo server: what they count is only their own run
        {
            name: 'visual',
            testMatch: PINS,
            use: {
                ...devices['Desktop Chrome'],
                baseURL: 'http://127.0.0.1:4173/ui/',
                locale: 'en-US',
                timezoneId: 'UTC',
                // grayscale text: LCD (subpixel) text flips per glyph when a layer is promoted, which differs from run to run
                launchOptions: { args: ['--disable-lcd-text'] },
            },
            // the pins' own server, never reused
            webServer: {
                // the demo's *-ui page is built here: this server starts first (a --no-deps run needs the page built before)
                command: 'npx vite build -c test/e2e/demo/page/vite.config.ts && node test/e2e/demo/server.ts',
                env: { E2E_SERVER_PORT: '4173' },
                url: 'http://127.0.0.1:4173/healthz',
                reuseExistingServer: false,
                stdout: 'pipe',
            },
        },
        {
            name: 'chromium',
            testIgnore: PINS,
            dependencies: ['visual'],
            use: { ...devices['Desktop Chrome'] },
            webServer: {
                // the demo app runs against the built packages (npm run build first); the visual server above built its *-ui page
                command: 'node test/e2e/demo/server.ts',
                url: 'http://127.0.0.1:4174/healthz',
                reuseExistingServer: !process.env.CI,
                stdout: 'pipe',
            },
        },
    ],
});
