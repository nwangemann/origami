// Whole-page shots of the tutorial at named playheads:
//   npm run shots -- <model> <playheads> [--sizes=1280x800,390x844] [--dsf=1] [--crop=x,y,w,h]
//                    [--out=<folder>] [--tier=low] [--shadow=basic]
//   npm run shots -- --set=look [--out=...]
//   npm run shots -- --set=preview [--only=swan]   (writes the link previews' pictures into public/)
//   npm run shots -- --set=readme       (writes the README's pictures into docs/images/)
//   npm run shots -- --set=stills [--only=choose-swan]   (writes the pages' stills into src/stills/)
//   npm run shots -- --set=models       (writes the menu's pictures into src/pictures/)
// `--port=` is the dev server's port (default 5184), `--out=` the folder (default shots/<model>).
// A playhead is a number or `end` (the finished model): a whole number is the paper at rest
// on that step, a fraction is the playhead held there mid-fold. One headless Chromium on the GPU,
// one page at a time. The page runs on Playwright's clock, stepped by the script, so a playhead
// gives the same frame whatever the machine's load. Starts its own Vite server on 5184 when none
// is running and stops what it started.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { PREVIEW_CORNER } from '../src/design/pages.ts';
import { published } from '../src/models/index.ts';
import { pictureJobs, takePicture } from './model-pictures.mjs';
import { previewFile } from './page-words.ts';
import { stillJobs, takeStill } from './stills.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** One step of the page's clock, in ms: two 60 Hz frames. */
const TICK_MS = 32;
/** Page time given to the paper, the camera and the card to settle before a shot, in ms. */
const SETTLE_REST_MS = 6000;
/** The same after Finish, until the petal that stays has come down (`PETAL_REST`), in ms. */
const SETTLE_END_MS = 10_500;
const SETTLE_HELD_MS = 3000;
/** The date the page's clock starts at, the same in every run. */
const CLOCK_START = new Date('2026-01-01T12:00:00Z');
/** The page counts as loaded up to here when no request has been in flight for this long, ms. */
const QUIET_MS = 200;
/** Ticks stepped with a real wait after each, once the canvas is on the page. */
const SCENE_TICKS = 30;
/** Longest real wait for the page's CSS transitions to end before a shot, in ms. */
const CSS_WAIT_MS = 3000;
/** Longest real wait for a model to load, in ms. */
const LOAD_TIMEOUT_MS = 90_000;

/** Named sets: each entry is one page load. */
const SETS = {
  // The look set for a change of color, light, material or garden: four moments of the crane and
  // the finished cup on a desktop, the finished crane on a phone both ways up.
  look: [
    { model: 'crane', playheads: ['9.4', '18.5', '20.5', 'end'], sizes: ['1280x800'] },
    { model: 'cup', playheads: ['end'], sizes: ['1280x800'] },
    { model: 'crane', playheads: ['end'], sizes: ['390x844', '844x390'] },
  ],
  // The pictures a shared link shows (`og:image`, scripts/page-head.ts), one a model: the finished
  // paper in the garden with the interface hidden, the top 1200x630 of a taller page. The page is
  // tall enough that the room the card leaves the model is the middle of the picture. The site's
  // lockup stands on a sheet of its own in the picture's lower left corner (`PREVIEW_CORNER`).
  preview: published.map(({ id }) => ({
    model: id,
    playheads: ['end'],
    sizes: ['1200x840'],
    crop: [0, 0, 1200, 630],
    hide: '.tutorial-top, .tutorial-card, .tutorial-notes, .sound-way',
    corner: true,
    jpeg: 80,
    file: `public/${previewFile(id)}`,
  })),
  // The README's pictures, of the site as it is: the first page as a returning visitor finds it
  // on a desktop, the chooser there with the paper boat in sight (`at` is the address of a page
  // that, like the landing, has no player), and on an upright phone the chooser with the crane, a
  // late step of the crane with its card and the finished cup.
  readme: [
    { landing: true, sizes: ['1400x860'], jpeg: 82, file: 'docs/images/garden.jpg' },
    {
      landing: true,
      at: '/choose?model=paper-boat',
      sizes: ['1400x860'],
      jpeg: 82,
      file: 'docs/images/chooser-computer.jpg',
    },
    {
      landing: true,
      at: '/choose?model=crane',
      sizes: ['390x844'],
      dsf: 2,
      jpeg: 82,
      file: 'docs/images/chooser-phone.jpg',
    },
    {
      model: 'crane',
      playheads: ['21'],
      sizes: ['390x844'],
      dsf: 2,
      jpeg: 82,
      file: 'docs/images/crane-step.jpg',
    },
    {
      model: 'cup',
      playheads: ['end'],
      sizes: ['390x844'],
      dsf: 2,
      jpeg: 82,
      file: 'docs/images/cup-finished.jpg',
    },
  ],
  // The model list's pictures: every published model, finished, on its own.
  models: pictureJobs,
  // The first page's stills: the view its scene opens on, for each screen shape and kind of visit.
  stills: stillJobs,
};
/** What the landing keeps on the device once its fold has been seen (src/state/landing.ts). */
const SEEN_KEY = 'origami:v1:seen';
/** What the chooser keeps once a model has been turned (src/state/chooser.ts). */
const TURNED_KEY = 'origami:v1:turned';

const args = process.argv.slice(2);
const flag = (name) =>
  args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? undefined;
const [model, playheads] = args.filter((a) => !a.startsWith('--'));
const set = flag('set');
const PORT = Number(flag('port') ?? 5184);
const BASE = `http://localhost:${PORT}`;
const dsf = Number(flag('dsf') ?? 1);
const tier = flag('tier') === 'low' ? 'low' : 'high';
/** `--shadow=basic` draws the sun's shadow as on a GPU that cannot compare depths. */
const look = `tier=${tier}${flag('shadow') === 'basic' ? '&shadow=basic' : ''}`;
const crop = flag('crop')?.split(',').map(Number);
const usage = () => {
  console.error(
    'usage: npm run shots -- <model> <playheads, e.g. 9.4,18.5,end> [--sizes=1280x800,390x844]\n' +
      '       [--dsf=1] [--crop=x,y,w,h] [--out=<folder>]\n' +
      `   or: npm run shots -- --set=<${Object.keys(SETS).join('|')}> [--out=...]`,
  );
  process.exit(2);
};
if (set ? !SETS[set] : !model || !playheads) usage();
if (!(dsf > 0) || (crop && (crop.length !== 4 || crop.some((v) => !Number.isFinite(v))))) usage();
const jobs = set
  ? SETS[set].filter((job) => !flag('only') || job.file?.includes(flag('only')))
  : [{ model, playheads: playheads.split(','), sizes: (flag('sizes') ?? '1280x800').split(',') }];
for (const job of jobs) {
  if (job.sizes.some((s) => !/^\d+x\d+$/.test(s))) usage();
  if (job.playheads?.some((p) => p !== 'end' && !(Number(p) >= 0))) usage();
}
const out = resolve(root, flag('out') ?? join('shots', set ?? model));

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

const started = Date.now();
let server;
if (!(await serving())) {
  // Vite itself, not through npx, so that stopping it leaves nothing behind.
  server = spawn(
    process.execPath,
    [join(root, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'],
    { cwd: root, stdio: 'ignore' },
  );
  for (let i = 0; i < 120 && !(await serving()); i++) await new Promise((r) => setTimeout(r, 500));
  if (!(await serving())) {
    server.kill();
    console.error('the dev server did not start');
    process.exit(1);
  }
}

/** Runs the page's clock on by `ms`, a frame pair at a time. */
async function run(page, ms) {
  for (let t = 0; t < ms; t += TICK_MS) await page.clock.runFor(TICK_MS);
}

/**
 * Lays the site's lockup on a washi sheet in the lower left corner of `box`, the part of the page
 * a picture keeps. It is the page's own `Lockup`, drawn by the page's own React (`urls` are the
 * addresses the page asked for), so a link's picture shows the mark as the site draws it.
 */
async function showCorner(page, urls, box) {
  const dep = (name) => {
    const url = urls.find((u) => new URL(u).pathname.endsWith(`/deps/${name}.js`));
    if (!url) throw new Error(`the page did not ask for ${name}`);
    return url;
  };
  const lockup =
    urls.find((u) => new URL(u).pathname === '/src/ui/Lockup.tsx') ?? `${BASE}/src/ui/Lockup.tsx`;
  const rooms = await page.evaluate(
    async ([lockupUrl, reactUrl, domUrl, corner, bottom]) => {
      const [{ Lockup }, React, dom] = await Promise.all(
        [lockupUrl, reactUrl, domUrl].map((u) => import(u)),
      );
      // The place is in the picture's own px and is the sheet; only the lockup on it is drawn larger.
      const place = document.createElement('div');
      place.style.cssText =
        `position:fixed;z-index:1000;left:${corner.insetPx}px;bottom:${bottom + corner.insetPx}px;` +
        'background:var(--washi);box-shadow:var(--sheet-line)';
      const sheet = document.createElement('div');
      sheet.style.cssText = `zoom:${corner.zoom};font-family:var(--font);color:var(--sumi);line-height:0`;
      place.append(sheet);
      document.body.append(place);
      (dom.default ?? dom)
        .createRoot(sheet)
        .render((React.default ?? React).createElement(Lockup, { size: corner.size }));
      // React draws on a message, which the page's paused clock does not hold back.
      while (!sheet.querySelector('.lockup-name'))
        await new Promise((r) => window.shotsWait(r, 20));
      await document.fonts.ready;

      // The lockup balances itself by the ink (`.lockup` in src/index.css): its own clear room is
      // the sheet's margin. What follows only measures it, for `SHOTS_CORNER=1`.
      const name = sheet.querySelector('.lockup-name');
      const paper = sheet.querySelector('.mark rect').getBoundingClientRect();
      const style = getComputedStyle(name);
      const pen = document.createElement('canvas').getContext('2d');
      pen.font = `${style.fontSize} ${style.fontFamily}`;
      const word = name.textContent.toUpperCase();
      const last = pen.measureText(word.at(-1));
      const caps = pen.measureText(word);
      // A box with no height stands on the baseline.
      const foot = document.createElement('span');
      foot.style.cssText = 'display:inline-block;width:0;height:0';
      name.append(foot);
      const baseline = foot.getBoundingClientRect().bottom;
      foot.remove();
      const z = corner.zoom;
      const room = paper.left - place.getBoundingClientRect().left;
      const letters = name.getBoundingClientRect();
      const track = parseFloat(style.letterSpacing) * z;
      const inkRight = letters.right - track - (last.width - last.actualBoundingBoxRight) * z;
      const capsMiddle =
        baseline - ((caps.actualBoundingBoxAscent - caps.actualBoundingBoxDescent) * z) / 2;
      const lift = (paper.top + paper.bottom) / 2 - capsMiddle;
      const after = place.getBoundingClientRect();
      return {
        left: room,
        top: paper.top - after.top,
        bottom: after.bottom - paper.bottom,
        right: after.right - inkRight,
        lift,
        capHeight: (caps.actualBoundingBoxAscent - caps.actualBoundingBoxDescent) * z,
        paper: paper.width,
        gap: letters.left - caps.actualBoundingBoxLeft * z - paper.right,
        sheet: [after.width, after.height],
      };
    },
    [
      lockup,
      dep('react'),
      dep('react-dom_client'),
      PREVIEW_CORNER,
      page.viewportSize().height - box[1] - box[3],
    ],
  );
  if (process.env.SHOTS_CORNER) console.log(JSON.stringify(rooms));
}

/** One model at one size: loads the page, then shoots each playhead in turn. */
async function shoot(browser, job, size) {
  const [width, height] = size.split('x').map(Number);
  const context = await browser.newContext({
    deviceScaleFactor: job.dsf ?? dsf,
    viewport: { width, height },
  });
  const label = job.landing ? 'landing' : job.model;
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(String(e)));
  // The page's own copy of the player module: the address the page asked for, since the dev
  // server adds a version to it after an edit and a second copy would hold another playhead.
  let playerUrl;
  let finishUrl;
  const urls = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === '/src/state/player.ts') playerUrl ??= r.url();
    if (new URL(r.url()).pathname === '/src/state/finish.ts') finishUrl ??= r.url();
    urls.push(r.url());
  });
  // Requests in flight, and when the last one started or ended.
  const net = { open: 0, last: Date.now() };
  const mark = (d) => () => {
    net.open += d;
    net.last = Date.now();
  };
  page.on('request', mark(1));
  page.on('requestfinished', mark(-1));
  page.on('requestfailed', mark(-1));
  /**
   * Resolves once the page has settled in real time: no request in flight for `QUIET_MS`, and
   * none started while the page then drew two real frames and its main thread took a turn of its
   * own. A compile or a module running between two requests keeps the thread busy with nothing
   * in flight, and a ResizeObserver (the canvas waits for one before it mounts the scene)
   * reports only when a real frame is drawn, which a busy machine delays.
   */
  const quiet = async () => {
    for (;;) {
      while (net.open > 0 || Date.now() - net.last < QUIET_MS)
        await page.waitForTimeout(QUIET_MS / 4);
      const seen = net.last;
      await page.evaluate(
        () =>
          new Promise((r) => window.shotsFrame(() => window.shotsFrame(() => window.shotsWait(r)))),
      );
      if (net.open === 0 && net.last === seen) return;
    }
  };
  try {
    // An installed clock still runs with real time until it is paused. Paused before the page
    // opens, it moves only when the script steps it. Loading needs the page's timers, so the
    // clock is stepped a tick at a time, and after each tick the script waits in real time
    // until the page has no request in flight: what the network and the compile take then costs
    // none of the page's own time, and every run shoots the same moments.
    await page.addInitScript(() => {
      // The real timer and the real frame callback, kept for real waits.
      window.shotsWait = window.setTimeout.bind(window);
      window.shotsFrame = window.requestAnimationFrame.bind(window);
    });
    await page.clock.install({ time: CLOCK_START });
    await page.clock.pauseAt(CLOCK_START);
    // The tier is forced: the page's clock is the script's, so its first frames say nothing.
    // The landing is shot as a returning visitor finds it: the crane folded.
    // A job may ask for a first visit instead (`first`), and is then shot as the scene shows.
    if (job.landing && !job.first)
      await page.addInitScript((key) => localStorage.setItem(key, '1'), SEEN_KEY);
    // The chooser of a visitor who has turned a model before.
    if (job.known) await page.addInitScript((key) => localStorage.setItem(key, '1'), TURNED_KEY);
    await page.goto(
      job.landing
        ? `${BASE}${job.at ?? '/'}${job.at?.includes('?') ? '&' : '?'}${look}`
        : `${BASE}/fold/${job.model}?${look}`,
    );
    let steps = 0;
    const t0 = Date.now();
    while (steps === 0 && !job.landing) {
      if (Date.now() - t0 > LOAD_TIMEOUT_MS) throw new Error(`${job.model} did not load`);
      await quiet();
      if (playerUrl)
        steps = await page.evaluate(async (url) => {
          window.shotsPlayer ??= await import(url);
          return window.shotsPlayer.usePlayer.getState().n;
        }, playerUrl);
      await page.clock.runFor(TICK_MS);
    }
    // The canvas and its scene mount after the model, through more of the same: carry on a
    // tick at a time until the canvas is there and the scene has had `SCENE_TICKS` to follow.
    for (let after = 0; after < SCENE_TICKS;) {
      if (Date.now() - t0 > LOAD_TIMEOUT_MS) throw new Error(`${label} drew no scene`);
      await quiet();
      if (after > 0 || (await page.locator('canvas').count()) > 0) after++;
      if (job.first && (await page.locator('.landing-stage.is-shown').count()) > 0) break;
      await page.clock.runFor(TICK_MS);
    }
    await quiet();
    if (job.first) {
      // A first visit's scene shows on its first view and holds it while it fades in: one tick
      // after it shows, the view is the opening one.
      while ((await page.locator('.landing-stage.is-shown').count()) === 0) {
        if (Date.now() - t0 > LOAD_TIMEOUT_MS) throw new Error(`${label} showed no scene`);
        await quiet();
        await page.clock.runFor(TICK_MS);
      }
      await page.clock.runFor(TICK_MS);
    } else await run(page, SETTLE_REST_MS);
    for (const name of job.playheads ?? ['rest']) {
      if (!job.landing) {
        const p = Math.min(steps, name === 'end' ? steps : Number(name));
        const rest = Number.isInteger(p);
        await page.evaluate(
          ([to, atRest]) => {
            const player = window.shotsPlayer;
            if (atRest) {
              player.endScrub();
              player.jump(to);
            } else player.scrub(to);
          },
          [p, rest],
        );
        // The last step waits for the visitor: `end` asks for the finish, as its button does.
        if (name === 'end') {
          await page.clock.runFor(TICK_MS);
          await page.evaluate(async (url) => (await import(url)).askFinish(), finishUrl);
        }
        await run(page, name === 'end' ? SETTLE_END_MS : rest ? SETTLE_REST_MS : SETTLE_HELD_MS);
      }
      // CSS transitions and animations keep real time, whatever the page's clock says: let the
      // ones that end (a card fading in) end.
      await page.evaluate(async (capMs) => {
        const ending = document
          .getAnimations()
          .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime ?? Infinity));
        const all = Promise.allSettled(ending.map((a) => a.finished));
        await Promise.race([all, new Promise((r) => window.shotsWait(r, capMs))]);
      }, CSS_WAIT_MS);
      if (job.hide)
        await page.evaluate((selector) => {
          for (const e of document.querySelectorAll(selector)) e.style.visibility = 'hidden';
        }, job.hide);
      const box = job.crop ?? crop;
      if (job.corner) await showCorner(page, urls, box ?? [0, 0, width, height]);
      const file = job.file
        ? resolve(root, job.file)
        : join(out, `${label}-${size}-${name === 'end' ? 'end' : `p${name}`}.png`);
      if (job.still) {
        const bytes = await takeStill(page, file, urls, job.box);
        console.log(`${file} ${bytes} bytes`);
        continue;
      }
      if (job.picture) {
        const bytes = await takePicture(page, urls, file);
        console.log(`${file} ${(bytes / 1024).toFixed(1)} KB`);
        continue;
      }
      await page.screenshot({
        path: file,
        ...(job.jpeg ? { type: 'jpeg', quality: job.jpeg } : {}),
        clip: box && { x: box[0], y: box[1], width: box[2], height: box[3] },
      });
      console.log(file);
    }
  } finally {
    for (const p of problems) console.error(`console error (${label} ${size}): ${p}`);
    await context.close();
  }
}

let code = 0;
let browser;
try {
  mkdirSync(out, { recursive: true });
  browser = await chromium.launch({
    executablePath: findBrowser(),
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
  });
  for (const job of jobs) for (const size of job.sizes) await shoot(browser, job, size);
  console.log(`${((Date.now() - started) / 1000).toFixed(1)} s`);
} catch (e) {
  console.error(e);
  code = 1;
} finally {
  await browser?.close();
  server?.kill();
}
process.exit(code);
