// What the probes share: reading arguments, a browser on the GPU, a plain server for a build and a
// development server of any checkout. Everything a probe starts it stops by its own handle.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from '@playwright/test';

/** The scene on the page, faded in. */
export const SHOWN = '.stage-canvas:not(.is-warming)';
/** What the landing keeps on the device once its fold has been seen (src/state/landing.ts). */
export const SEEN_KEY = 'origami:v1:seen';

/** The slowed devices of the load report: how many times slower the processor, ms, Mbit/s down and up. */
const PROFILES = {
  desktop: { cpu: 1 },
  mid: { cpu: 4, line: [60, 9, 3] },
  low: { cpu: 6, line: [150, 1.6, 0.75] },
};

export const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

/** `--name=value` and `--name` apart from the rest. */
export function readArgs(argv = process.argv.slice(2)) {
  const flag = (name, fallback) =>
    argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
  return {
    rest: argv.filter((a) => !a.startsWith('--')),
    flag,
    has: (name) => argv.includes(`--${name}`),
  };
}

/** Says how a probe is called and ends it. */
export function usage(line) {
  console.error(`usage: node scripts/probes/${line}`);
  process.exit(2);
}

/** A folder that holds a build, or the probe ends. */
export function buildFolder(folder, line) {
  if (!folder) usage(line);
  const at = resolve(folder);
  if (!existsSync(join(at, 'index.html'))) {
    console.error(`${at} holds no index.html: build one with npx vite build --outDir <folder>`);
    process.exit(2);
  }
  return at;
}

/** `393x670,1280x800` as [width, height] pairs. */
export const sizesOf = (text) => text.split(',').map((s) => s.split('x').map(Number));

/**
 * Full Chromium, headless, drawing on the machine's own GPU. Its contexts run no service worker,
 * which would answer requests a probe means to see, unless a probe asks for it (offline.mjs).
 */
export async function launch() {
  const browser = await chromium.launch({
    channel: 'chromium',
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
  });
  const plain = browser.newContext.bind(browser);
  // Taken away, not blocked: Playwright's block writes a warning into the page's console.
  browser.newContext = async (options) => {
    const context = await plain(options);
    if (options?.serviceWorkers !== 'allow')
      await context.addInitScript('delete Navigator.prototype.serviceWorker');
    return context;
  };
  return browser;
}

/** Slows a page to one of the profiles. */
export async function slow(cdp, name) {
  const profile = PROFILES[name];
  if (!profile) throw new Error(`no profile ${name}: ${Object.keys(PROFILES).join(', ')}`);
  await cdp.send('Network.enable');
  if (profile.line) {
    const [latency, down, up] = profile.line;
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency,
      downloadThroughput: down * 125_000,
      uploadThroughput: up * 125_000,
    });
  }
  if (profile.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
}

export const listen = (server) =>
  new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${server.address().port}`));
  });

export function stop(server) {
  server.closeAllConnections();
  server.close();
}

/** The file an address of a build made for the root stands for: any page is index.html, a missing file null. */
export function fileOf(dist, pathname) {
  const file = join(dist, decodeURIComponent(pathname));
  if (existsSync(file) && statSync(file).isFile()) return file;
  return extname(pathname) ? null : join(dist, 'index.html');
}

/** What a host sends compressed. */
export const TEXT = new Set(['.html', '.js', '.css', '.json', '.svg', '.webmanifest']);

/**
 * Serves a build made for the root on a free port, nothing kept by the browser. `gzip` compresses
 * text as a host does, which any reading of a load's time needs.
 */
export async function serveBuild(dist, { gzip = false } = {}) {
  const packed = new Map();
  const server = createServer((req, res) => {
    const file = fileOf(dist, new URL(req.url, 'http://x').pathname);
    if (!file) return res.writeHead(404).end();
    const zip = gzip && TEXT.has(extname(file));
    if (zip && !packed.has(file)) packed.set(file, gzipSync(readFileSync(file)));
    return res
      .writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
        ...(zip ? { 'content-encoding': 'gzip' } : {}),
      })
      .end(zip ? packed.get(file) : readFileSync(file));
  });
  return { base: await listen(server), stop: () => stop(server) };
}

/** Starts a checkout's own development server; a port that is taken is an error. */
export async function devServer(checkout, port) {
  const base = `http://localhost:${port}`;
  const answers = () =>
    fetch(base).then(
      (r) => r.ok,
      () => false,
    );
  if (await answers()) throw new Error(`port ${port} is taken`);
  const vite = join(checkout, 'node_modules/vite/bin/vite.js');
  const child = spawn(process.execPath, [vite, '--port', String(port), '--strictPort'], {
    cwd: checkout,
    stdio: 'ignore',
  });
  for (let i = 0; i < 120 && child.exitCode === null; i++) {
    if (await answers()) return { base, stop: () => child.kill() };
    await new Promise((r) => setTimeout(r, 500));
  }
  child.kill();
  throw new Error(`no development server of ${checkout} on ${port}`);
}
