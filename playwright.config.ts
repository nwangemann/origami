import { defineConfig, devices } from '@playwright/test';

// Browser tests run against a production build made for a folder of a host (`/origami/`, as a
// GitHub Pages project site), served by scripts/pages-server.mjs, which answers as that host does:
// an address that is no file gets `404.html` and status 404. The build goes into a folder of its
// own, so `dist/` is left alone.
const PORT = 4198;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const BASE = '/origami/';
const HOST_ROOT = 'dist-e2e';

// Without a GPU (CI) Chromium draws WebGL in software, with Playwright's own flags. On a Mac the
// headless browser must be told to use the GPU.
const onGpu = process.platform === 'darwin' && !process.env.CI;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  ...(process.env.CI ? { workers: 1 } : {}),
  // The tests that fold a model to its finish ask for three times this (`test.slow()`).
  timeout: process.env.CI ? 240_000 : 60_000,
  expect: { timeout: process.env.CI ? 30_000 : 15_000 },
  forbidOnly: !!process.env.CI,
  // On CI also the HTML report, which the workflow keeps when a run fails; it is never opened. The
  // list puts each test's time in the log.
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: ORIGIN + BASE,
    // A request the service worker answers is not seen by `page.route`. It has a probe of its own
    // (scripts/probes/offline.mjs).
    serviceWorkers: 'block',
    // Small, so that software drawing stays quick.
    viewport: { width: 800, height: 600 },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 800, height: 600 },
        launchOptions: {
          args: onGpu ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [],
        },
      },
    },
  ],
  webServer: {
    command:
      `npm run build -- --outDir ${HOST_ROOT}${BASE} --emptyOutDir && ` +
      `node scripts/pages-server.mjs ${HOST_ROOT} --base=${BASE} --port=${PORT}`,
    env: { SITE_BASE: BASE },
    url: ORIGIN + BASE,
    // Never another server already on the port: it could be another build, or another site.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
