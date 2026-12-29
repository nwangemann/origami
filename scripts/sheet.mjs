// Contact sheets: `npm run sheet -- <model> <steps> [frames] [--out=<folder>]` screenshots
// /lab/sheet into shots/<model>/<steps>.png, or <steps>.png in the folder given (headless Chromium
// on the GPU). Steps are 1-based, e.g. 1-6 or 3.
// Starts its own Vite server on 5184 when none is running and stops what it started.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5184;
const BASE = `http://localhost:${PORT}`;
const args = process.argv.slice(2);
const [model, steps = '1-999', frames = '8'] = args.filter((a) => !a.startsWith('--'));
if (!model) {
  console.error('usage: npm run sheet -- <model> <steps, e.g. 1-6> [frames] [--out=<folder>]');
  process.exit(2);
}

/** ORIGAMI_CHROMIUM, else the newest headless shell in Playwright's cache (any build number). */
function findBrowser() {
  if (process.env.ORIGAMI_CHROMIUM) return process.env.ORIGAMI_CHROMIUM;
  const cache = join(homedir(), 'Library/Caches/ms-playwright');
  if (!existsSync(cache)) return undefined;
  const builds = readdirSync(cache)
    .filter((d) => d.startsWith('chromium_headless_shell-'))
    .toSorted((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const b of builds) {
    for (const sub of readdirSync(join(cache, b))) {
      const exe = join(cache, b, sub, 'chrome-headless-shell');
      if (existsSync(exe)) return exe;
    }
  }
  return undefined;
}

async function serving() {
  try {
    return (await fetch(BASE)).ok;
  } catch {
    return false;
  }
}

let server;
if (!(await serving())) {
  server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], {
    cwd: root,
    stdio: 'ignore',
  });
  for (let i = 0; i < 120 && !(await serving()); i++) await new Promise((r) => setTimeout(r, 500));
  if (!(await serving())) {
    server.kill();
    console.error('the dev server did not start');
    process.exit(1);
  }
}

let code = 0;
const browser = await chromium.launch({
  executablePath: findBrowser(),
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
});
try {
  const f = Number(frames);
  const page = await browser.newPage({ viewport: { width: f * 246 + 6, height: 1000 } });
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(String(e)));
  await page.goto(`${BASE}/lab/sheet?model=${model}&steps=${steps}&frames=${frames}`);
  await page.waitForSelector('body[data-sheet-ready]', { timeout: 120_000 });
  const h = await page.evaluate(() => Math.ceil(document.querySelector('.sheet').scrollHeight));
  await page.setViewportSize({ width: f * 246 + 6, height: h });
  await page.waitForTimeout(1500);
  const given = args.find((a) => a.startsWith('--out='))?.slice('--out='.length);
  const dir = resolve(root, given ?? join('shots', model));
  mkdirSync(dir, { recursive: true });
  const out = join(dir, `${steps}.png`);
  await page.locator('.sheet').screenshot({ path: out });
  console.log(out);
  for (const p of problems) console.error(`console error: ${p}`);
} catch (e) {
  console.error(e);
  code = 1;
} finally {
  await browser.close();
  server?.kill();
}
process.exit(code);
