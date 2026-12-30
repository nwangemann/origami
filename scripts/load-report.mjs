// How long the page takes to load, on a production build and this machine's own GPU:
//   npm run load:report -- [--profile=desktop,mid,low] [--path=/,/fold/crane] [--runs=5]
//                          [--dist=<folder>] [--against=<folder>] [--seen] [--json=<file>]
// Builds into a temporary folder (or serves `--dist`), serves it with brotli, and opens each path
// in one browser, one page at a time: a first visit with an empty cache, then a repeat visit. The
// page's own marks (`src/state/milestones.ts`) name the milestones. `--against` measures an older
// build in the same rounds and prints what changed. The kilobytes are given twice: once the scene
// shows, and settled, when nothing more has been asked for in a while (the garden then brings in
// the chooser), with the number of requests. The runs go round all
// profiles and paths in turn, so a slow spell of the machine falls on every row alike. Prints
// medians with their lowest and highest run, and how busy the machine was with other work. Stops
// and removes what it made, also when interrupted.
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { brotliCompress } from 'node:zlib';
import { chromium } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Processor slowdown, network (latency in ms, megabits a second) and screen of each profile. */
const PROFILES = {
  desktop: { cpu: 1, net: null, viewport: { width: 1280, height: 800 }, dsf: 2 },
  mid: { cpu: 4, net: { ms: 60, down: 9, up: 3 }, viewport: { width: 390, height: 844 }, dsf: 3 },
  low: {
    cpu: 6,
    net: { ms: 150, down: 1.6, up: 0.75 },
    viewport: { width: 390, height: 844 },
    dsf: 2,
  },
};
const PATHS = ['/', '/fold/crane'];
const VISITS = ['first', 'repeat'];
/** The times of a visit, in the order of the table. */
const TIMES = [
  ['paint', 'first paint'],
  ['words', 'first words'],
  ['chunk', 'scene chunk'],
  ['model', 'model ready'],
  ['draw', 'first draw'],
  ['tier', 'tier probe'],
  ['shown', 'scene shown'],
  ['frozen', 'longest frozen'],
];
const KINDS = ['html', 'js', 'css', 'font', 'motions', 'framing', 'openness', 'other'];
/** Longest wait for a visit's milestones, and for its last request, ms. */
const VISIT_TIMEOUT_MS = 60_000;
/** A visit is settled once no request has been open or begun for this long, ms. */
const QUIET_MS = 3000;
/** Frozen stretches count until this long after the scene is shown, ms. */
const AFTER_SHOWN_MS = 1000;
/**
 * The share of the processors other work may use before the table is not to be trusted. A desktop
 * with an ordinary browser open uses about 0.2; the page itself needs two or three processors.
 */
const BUSY_SHARE = 0.4;
/** How long that share is sampled for before each visit pair, ms. */
const SAMPLE_MS = 400;
/** 95% limits of a normal spread, and the spread of a median against that of a mean. */
const Z95 = 1.96;
const MEDIAN_SPREAD = 1.253;
/** How far whole reports drift apart, all rows together, as a share of the time read. */
const DRIFT_SHARE = 0.03;

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const known = /^--(profile|path|runs|dist|against|json)=.+|^--seen$/;
const profiles = (flag('profile') ?? Object.keys(PROFILES).join(',')).split(',');
const paths = (flag('path') ?? PATHS.join(',')).split(',');
const runs = Number(flag('runs') ?? 5);
const seen = args.includes('--seen');
if (
  args.some((a) => !known.test(a)) ||
  profiles.some((p) => !Object.hasOwn(PROFILES, p)) ||
  paths.some((p) => !p.startsWith('/')) ||
  !(Number.isInteger(runs) && runs > 0)
) {
  console.error(
    'usage: npm run load:report -- [--profile=desktop,mid,low] [--path=/,/fold/crane] [--runs=5]\n' +
      '       [--dist=<a build>] [--against=<an older build>] [--seen] [--json=<file>]',
  );
  process.exit(2);
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const median = (xs) => {
  const v = xs.toSorted((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};

// ---------------------------------------------------------------- what is started, and stopped

let browser;
const servers = [];
let temporary;
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await browser?.close().catch(() => {});
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
  if (temporary) rmSync(temporary, { recursive: true, force: true });
}
for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
  ['SIGHUP', 129],
]) {
  process.on(signal, () => {
    void stop().finally(() => process.exit(code));
  });
}

// ---------------------------------------------------------------- the build and its server

async function build() {
  const { build: viteBuild } = await import('vite');
  temporary = mkdtempSync(join(tmpdir(), 'origami-load-'));
  await viteBuild({ root, logLevel: 'error', build: { outDir: temporary, emptyOutDir: false } });
  return temporary;
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.webp': 'image/webp',
};
/** Already compressed: sent as they are. */
const PACKED = new Set(['.woff2', '.woff', '.webp', '.png', '.jpg']);

function kindOf(file) {
  const ext = extname(file);
  // A build's baked files have a hash in their names; those of an older build have none.
  const baked = /(\.\w+)?\.baked(-[0-9a-f]+)?\.json$/.exec(file);
  if (baked) return { '.open': 'openness', '.frame': 'framing' }[baked[1]] ?? 'motions';
  if (ext === '.html' || ext === '.js' || ext === '.css') return ext.slice(1);
  return ext.startsWith('.woff') ? 'font' : 'other';
}

const compress = promisify(brotliCompress);
/** Files as sent, made once each: brotli at its best, as a host that compresses ahead does. */
const ready = new Map();
function sendable(file) {
  let made = ready.get(file);
  if (!made) {
    const raw = readFileSync(file);
    const packed = PACKED.has(extname(file));
    const etag = `"${createHash('sha1').update(raw).digest('hex').slice(0, 16)}"`;
    made = (packed ? Promise.resolve(raw) : compress(raw)).then((body) => ({ body, packed, etag }));
    ready.set(file, made);
  }
  return made;
}

/** Bytes sent since the visit began, by kind, and the requests answered. */
let sent = {};
let answered = 0;
const resetSent = () => {
  answered = 0;
  sent = Object.fromEntries(KINDS.map((k) => [k, 0]));
};

/**
 * Serves the build as a static host would: files with a hash in their name are kept for good, the
 * rest are asked for again and answered 304 when unchanged; an address with no file is the page.
 */
async function answer(dist, req, res) {
  answered++;
  const { pathname } = new URL(req.url, 'http://localhost');
  let file = join(dist, decodeURIComponent(pathname));
  if (!file.startsWith(dist)) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(file) || !statSync(file).isFile()) {
    if (extname(pathname)) {
      res.writeHead(404).end();
      return;
    }
    file = join(dist, 'index.html');
  }
  const { body, packed, etag } = await sendable(file);
  const headers = {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': pathname.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : 'no-cache',
    ETag: etag,
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers).end();
    return;
  }
  if (!packed) headers['Content-Encoding'] = 'br';
  sent[kindOf(file)] += body.length;
  res.writeHead(200, { ...headers, 'Content-Length': body.length }).end(body);
}

/** Starts the server on a free port and returns its address. */
async function serve(dist) {
  const server = createServer((req, res) => {
    answer(dist, req, res).catch((e) => {
      console.error(String(e));
      res.destroy();
    });
  });
  servers.push(server);
  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', done);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

// ---------------------------------------------------------------- the machine

function cpuTimes() {
  let idle = 0;
  let all = 0;
  for (const { times } of cpus()) {
    idle += times.idle;
    for (const t of Object.values(times)) all += t;
  }
  return { idle, all };
}

/** The share of all processors in use over a moment in which this script does nothing. */
async function busyShare() {
  const a = cpuTimes();
  await sleep(SAMPLE_MS);
  const b = cpuTimes();
  return 1 - (b.idle - a.idle) / (b.all - a.all);
}

// ---------------------------------------------------------------- one visit

/**
 * Runs in the page before its own code. Keeps the gaps between frames from the first frame on
 * (before it the page waits for its stylesheet, and is not frozen), and when the first fade of
 * some text began: the browser's own measure leaves out text that starts transparent, and then
 * reports the next repaint instead, which may be seconds later.
 */
function watchPage() {
  document.addEventListener('animationstart', (e) => {
    if (e.target.textContent.trim()) window.loadFadeAt ??= performance.now();
  });
  const gaps = [];
  let last = null;
  const tick = () => {
    const now = performance.now();
    if (last !== null) gaps.push([last, now - last]);
    last = now;
    if (!window.loadGapsDone) requestAnimationFrame(tick);
  };
  window.loadGaps = gaps;
  requestAnimationFrame(tick);
}

/** Runs in the page: its marks and first paint, once the scene is shown; null until then. */
function readPage([landing, after]) {
  const marks = {};
  for (const e of performance.getEntriesByType('mark')) {
    if (e.name.startsWith('o:')) marks[e.name.slice(2)] ??= { at: e.startTime, detail: e.detail };
  }
  const wanted = ['scene-chunk', 'paper-chunk', 'model-ready', 'first-draw', 'tier', 'stage-shown'];
  if (landing) wanted.push('landing-shown');
  if (wanted.some((n) => !marks[n])) return null;
  const at = (n) => marks[n].at;
  const shown = Math.max(at('stage-shown'), at('first-draw'), landing ? at('landing-shown') : 0);
  if (performance.now() < shown + after) return null;
  window.loadGapsDone = true;
  const [paint, content] = ['first-paint', 'first-contentful-paint'].map(
    (name) => performance.getEntriesByName(name)[0]?.startTime ?? Infinity,
  );
  return {
    paint,
    words: Math.min(content, window.loadFadeAt ?? Infinity),
    chunk: Math.max(at('scene-chunk'), at('paper-chunk')),
    model: at('model-ready'),
    draw: at('first-draw'),
    tier: at('tier'),
    shown,
    frozen: Math.max(...window.loadGaps.filter(([t]) => t < shown + after).map(([, d]) => d)),
    chosen: marks.tier.detail.tier + (marks.tier.detail.remembered ? ' (remembered)' : ''),
    frameMs: marks.tier.detail.frameMs,
  };
}

async function visit(context, profile, base, path) {
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  if (profile.net) {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: profile.net.ms,
      downloadThroughput: (profile.net.down * 1e6) / 8,
      uploadThroughput: (profile.net.up * 1e6) / 8,
    });
  }
  if (profile.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
  const open = new Set();
  let lastAt = Date.now();
  const note = (change) => (e) => {
    lastAt = Date.now();
    open[change](e.requestId);
  };
  cdp.on('Network.requestWillBeSent', note('add'));
  cdp.on('Network.loadingFinished', note('delete'));
  cdp.on('Network.loadingFailed', note('delete'));
  await page.addInitScript(watchPage);
  if (seen) await page.addInitScript(() => localStorage.setItem('origami:v1:seen', '1'));
  resetSent();
  await page.goto(base + path, { waitUntil: 'commit' });
  const until = Date.now() + VISIT_TIMEOUT_MS;
  let read = null;
  while (Date.now() < until && !(read && open.size === 0)) {
    await sleep(100);
    read ??= await page.evaluate(readPage, [path === '/', AFTER_SHOWN_MS]);
  }
  const bytes = { ...sent };
  const isSettled = () => open.size === 0 && Date.now() - lastAt >= QUIET_MS;
  while (Date.now() < until && !isSettled()) await sleep(100);
  const settled = isSettled();
  await page.close();
  if (problems.length) throw new Error(`${path}: the page failed: ${problems[0]}`);
  if (!read) throw new Error(`${path}: the scene was not shown in ${VISIT_TIMEOUT_MS / 1000} s`);
  if (!settled) throw new Error(`${path}: still loading after ${VISIT_TIMEOUT_MS / 1000} s`);
  return { ...read, bytes, settledBytes: { ...sent }, requests: answered };
}

const contextFor = (profile) =>
  browser.newContext({
    viewport: profile.viewport,
    deviceScaleFactor: profile.dsf,
    serviceWorkers: 'block',
  });

// ---------------------------------------------------------------- the table

const seconds = (ms) => (ms / 1000).toFixed(2);
const percent = (share) => `${Math.round(100 * share)}%`;

/** `median (lowest to highest)` of one time over a row's visits, in seconds. */
function cell(visits, key) {
  const v = visits.map((r) => r[key]);
  return `${seconds(median(v))} (${seconds(Math.min(...v))}–${seconds(Math.max(...v))})`;
}

/**
 * How far two medians may differ with nothing changed, ms: the chance in this many runs (95 times
 * in 100) and, between two reports, `drift`, the machine's from one to the next.
 */
function noise(rows, key, drift) {
  let squares = 0;
  let freedom = 0;
  let longest = 0;
  for (const { visits } of rows) {
    const v = visits.map((r) => r[key]);
    longest = Math.max(longest, median(v));
    const mean = v.reduce((s, x) => s + x, 0) / v.length;
    for (const x of v) squares += (x - mean) ** 2;
    freedom += v.length - 1;
  }
  const chance = Z95 * MEDIAN_SPREAD * Math.sqrt((2 * squares) / freedom / runs);
  return Math.hypot(chance, drift * longest);
}

function table(head, lines) {
  const wide = head.map((h, i) => Math.max(h.length, ...lines.map((l) => l[i].length)));
  const row = (l) => `| ${l.map((c, i) => c.padEnd(wide[i])).join(' | ')} |`;
  return [row(head), `| ${wide.map((w) => '-'.repeat(w)).join(' | ')} |`, ...lines.map(row)].join(
    '\n',
  );
}

function tiersOf(visits) {
  const count = {};
  for (const v of visits) count[v.chosen] = (count[v.chosen] ?? 0) + 1;
  const names = Object.keys(count);
  return names.length === 1 ? names[0] : names.map((n) => `${count[n]} ${n}`).join(', ');
}

const same = (a, b) => a.path === b.path && a.profile === b.profile && a.visit === b.visit;

/** What changed from the older build to the present one, row by row. */
function printChange(rows) {
  const lines = rows
    .filter((r) => r.build === 'now')
    .map((r) => {
      const old = rows.find((o) => o.build === 'before' && same(o, r));
      const ofProfile = rows.filter((o) => o.profile === r.profile);
      const cells = TIMES.map(([k]) => {
        const change = median(r.visits.map((v) => v[k])) - median(old.visits.map((v) => v[k]));
        const sign = change < 0 ? '-' : '+';
        return `${sign}${seconds(Math.abs(change))} (${seconds(noise(ofProfile, k, 0))})`;
      });
      return [r.path, r.profile, r.visit, ...cells];
    });
  console.log('\nChange from before to now, s (the smallest to believe)\n');
  console.log(table(['path', 'profile', 'visit', ...TIMES.map(([, t]) => t)], lines));
}

function print(rows, busy, load, gpu, tookMs) {
  const two = rows.some((r) => r.build === 'before');
  const buildOf = (r) => (two ? [r.build] : []);
  const buildHead = two ? ['build'] : [];
  console.log(`\nSeconds from the start of the visit: median (lowest–highest) of ${runs}\n`);
  console.log(
    table(
      ['path', 'profile', 'visit', ...buildHead, ...TIMES.map(([, t]) => t), 'tier'],
      rows.map((r) => [
        r.path,
        r.profile,
        r.visit,
        ...buildOf(r),
        ...TIMES.map(([k]) => cell(r.visits, k)),
        tiersOf(r.visits),
      ]),
    ),
  );
  if (two && runs > 1) printChange(rows);
  if (!two && runs > 1) {
    console.log('\nThe smallest change to believe between two such reports, s\n');
    console.log(
      table(
        ['profile', ...TIMES.map(([, t]) => t)],
        profiles.map((p) => [
          p,
          ...TIMES.map(([k]) => {
            const ofProfile = rows.filter((r) => r.profile === p);
            return seconds(noise(ofProfile, k, DRIFT_SHARE));
          }),
        ]),
      ),
    );
  }
  console.log(
    '\nKilobytes sent (brotli) by the time the scene shows, and settled with all requests\n',
  );
  const kb = (r, k) =>
    (median(r.visits.map((v) => v.bytes[k])) / 1024).toFixed(1).replace(/\.0$/, '');
  // The profiles ask for the same files: one of them stands for all.
  const some = rows.filter((r) => r.profile === profiles[0]);
  console.log(
    table(
      ['path', 'visit', ...buildHead, ...KINDS, 'all', 'all but openness', 'settled', 'requests'],
      some.map((r) => {
        const sum = (skip, of = 'bytes') =>
          median(r.visits.map((v) => KINDS.reduce((s, k) => s + (k === skip ? 0 : v[of][k]), 0))) /
          1024;
        return [
          r.path,
          r.visit,
          ...buildOf(r),
          ...KINDS.map((k) => kb(r, k)),
          sum(null).toFixed(0),
          sum('openness').toFixed(0),
          sum(null, 'settledBytes').toFixed(0),
          median(r.visits.map((v) => v.requests)).toFixed(0),
        ];
      }),
    ),
  );
  const over = busy.filter((b) => b > BUSY_SHARE).length;
  console.log(
    `\nGPU: ${gpu}\nMachine: load average ${load.map((l) => l.toFixed(1)).join(' to ')}; other work on ` +
      `${percent(median(busy))} of the processors (highest ${percent(Math.max(...busy))}, over ` +
      `${percent(BUSY_SHARE)} in ${over} of ${busy.length} samples)\nTook ${Math.round(tookMs / 1000)} s`,
  );
  if (median(busy) > BUSY_SHARE || over > busy.length / 4) {
    console.log('\nWARNING: the machine was too busy. Do not trust or keep these times.');
  }
}

// ---------------------------------------------------------------- the run

async function main() {
  const began = Date.now();
  const load = [loadavg()[0]];
  const folders = [['now', flag('dist') ? resolve(flag('dist')) : await build()]];
  if (flag('against')) folders.unshift(['before', resolve(flag('against'))]);
  const builds = [];
  for (const [name, dist] of folders) {
    if (!existsSync(join(dist, 'index.html'))) throw new Error(`no build in ${dist}`);
    builds.push({ name, base: await serve(dist) });
  }
  const executablePath = process.env.ORIGAMI_CHROMIUM;
  browser = await chromium.launch({
    ...(executablePath ? { executablePath } : { channel: 'chromium' }),
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
    handleSIGINT: false,
    handleSIGTERM: false,
    handleSIGHUP: false,
  });
  // A visit to each path that is not counted: the files are compressed and the graphics driver's
  // shader cache is filled, so that no counted run pays for either.
  let gpu = '';
  for (const path of paths) {
    const context = await contextFor(PROFILES.desktop);
    for (const { base } of builds) await visit(context, PROFILES.desktop, base, path);
    if (!gpu) {
      const page = await context.newPage();
      gpu = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const info = gl?.getExtension('WEBGL_debug_renderer_info');
        return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'none';
      });
    }
    await context.close();
  }
  if (/swiftshader|software|none/i.test(gpu)) throw new Error(`no real GPU (${gpu})`);
  const rows = paths.flatMap((path) =>
    profiles.flatMap((profile) =>
      VISITS.flatMap((v) =>
        builds.map(({ name }) => ({ path, profile, visit: v, build: name, visits: [] })),
      ),
    ),
  );
  const busy = [];
  for (let i = 0; i < runs; i++) {
    for (const path of paths) {
      for (const profile of profiles) {
        // Two builds take turns at going first.
        for (const { name, base } of i % 2 ? builds.toReversed() : builds) {
          await sleep(SAMPLE_MS);
          busy.push(await busyShare());
          const mine = rows.filter(
            (r) => r.path === path && r.profile === profile && r.build === name,
          );
          const context = await contextFor(PROFILES[profile]);
          for (const row of mine) {
            row.visits.push(await visit(context, PROFILES[profile], base, path));
          }
          await context.close();
        }
      }
    }
    if (process.stderr.isTTY) process.stderr.write(`\rround ${i + 1} of ${runs}`);
  }
  load.push(loadavg()[0]);
  print(rows, busy, load, gpu, Date.now() - began);
  const json = flag('json');
  if (json) writeFileSync(resolve(json), JSON.stringify({ gpu, load, busy, runs, rows }, null, 1));
}

let failed = false;
try {
  await main();
} catch (e) {
  // An interrupted run fails too, as its browser goes: the signal's own exit code stands.
  if (!stopping) {
    failed = true;
    console.error(e instanceof Error ? e.message : e);
  }
}
await stop();
if (failed) process.exitCode = 1;
