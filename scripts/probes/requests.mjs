// Who asks for what, when, and is anything asked for in vain? Every request of a first visit to a
// build made for the root, on a slowed device:
//   node scripts/probes/requests.mjs <build> [<build> ...] [--profile=low|mid|desktop]
//     [--path=/,/fold/crane] [--repeat] [--csp="<the build's line>"] [--block=<regex>] [--once]
// For each path: every request with its start, first byte, end, KB, who asked (the page, a preload,
// the script) and its priority; then the page's marks. --repeat adds a second visit with the cache
// filled. --csp serves under that policy. --block answers the matching files 404 (--once: the first
// time only) to watch the order after a failure, and is then not judged. Exits 1 on a file asked for
// twice, an unused preload, a 404 or a page error. About a minute and a half.
import { readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { TEXT, TYPES, buildFolder, fileOf, launch, listen, readArgs, slow, stop } from './lib.mjs';

const { rest: given, flag, has } = readArgs();
const LINE =
  'requests.mjs <build> ... [--profile=] [--path=] [--repeat] [--csp=] [--block=] [--once]';
const builds = (given.length ? given : [undefined]).map((d) => buildFolder(d, LINE));
const paths = flag('path', '/,/fold/crane,/fold/cup,/fold/nope').split(',');
const policy =
  flag('csp') && `default-src 'self'; ${flag('csp').replace(/^Content-Security-Policy: /, '')}`;
const block = flag('block') && new RegExp(flag('block'));
const cache = new Map();
let failed = 0;
let refused = new Set();
const serve = (dist) =>
  createServer((q, r) => {
    const p = new URL(q.url, 'http://x').pathname;
    if (block?.test(p) && !(has('once') && refused.has(p))) {
      refused.add(p);
      return r.writeHead(404, { 'cache-control': 'no-store' }).end();
    }
    const f = fileOf(dist, p);
    if (!f) return r.writeHead(404).end();
    const text = TEXT.has(extname(f));
    const h = {
      'content-type': TYPES[extname(f)] ?? 'application/octet-stream',
      'cache-control': p.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
      etag: `"${statSync(f).mtimeMs}"`,
      ...(policy ? { 'content-security-policy': policy } : {}),
      ...(text ? { 'content-encoding': 'br' } : {}),
    };
    if (q.headers['if-none-match'] === h.etag) return r.writeHead(304, h).end();
    if (!cache.has(f)) cache.set(f, text ? brotliCompressSync(readFileSync(f)) : readFileSync(f));
    return r.writeHead(200, { ...h, 'content-length': cache.get(f).length }).end(cache.get(f));
  });
const b = await launch();
const short = (u) => new URL(u).pathname.replace(/-[\w-]{8}(\.\w+)$/, '$1');
for (const dist of builds) {
  const s = serve(dist);
  const base = await listen(s);
  // compress everything first, so no counted request waits for it
  {
    const c = await b.newContext();
    const p = await c.newPage();
    for (const path of paths) {
      refused = new Set(['all']);
      await p.goto(base + path);
      await p.waitForTimeout(1200);
    }
    await c.close();
  }
  for (const path of paths) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    for (const visit of has('repeat') ? ['first', 'repeat'] : ['first']) {
      refused = new Set();
      const page = await ctx.newPage();
      const said = [];
      const req = new Map();
      page.on(
        'console',
        (m) =>
          ['error', 'warning'].includes(m.type()) &&
          !/THREE.Clock/.test(m.text()) &&
          said.push(`${m.type()}: ${m.text().slice(0, 200)}`),
      );
      page.on('pageerror', (e) => said.push('pageerror: ' + e));
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Log.enable');
      cdp.on('Log.entryAdded', (e) => said.push(`${e.entry.level}: ${e.entry.text.slice(0, 200)}`));
      await slow(cdp, flag('profile', 'low'));
      let t0;
      cdp.on('Network.requestWillBeSent', (e) => {
        t0 ??= e.timestamp;
        req.set(e.requestId, {
          url: e.request.url,
          at: e.timestamp - t0,
          pri: e.request.initialPriority,
          by: e.request.isLinkPreload ? 'preload' : e.initiator.type,
        });
      });
      cdp.on('Network.requestServedFromCache', (e) => {
        req.get(e.requestId).cache = true;
      });
      cdp.on('Network.responseReceived', (e) => {
        const r = req.get(e.requestId);
        if (r) {
          r.status = e.response.status;
          r.first = e.timestamp - t0;
          r.cache ||= e.response.fromDiskCache;
        }
      });
      cdp.on('Network.loadingFinished', (e) => {
        const r = req.get(e.requestId);
        if (r) {
          r.end = e.timestamp - t0;
          r.kb = e.encodedDataLength / 1024;
        }
      });
      await page.goto(base + path, { waitUntil: 'commit' });
      await page
        .waitForFunction(() => performance.getEntriesByName('o:stage-shown').length > 0, null, {
          timeout: /nope/.test(path) || block ? 9000 : 60000,
        })
        .catch(() => {});
      await page.waitForTimeout(6000); // Chromium warns of an unused preload a few seconds after the page's load event
      const m = await page.evaluate(() =>
        [...performance.getEntriesByType('mark'), ...performance.getEntriesByType('paint')]
          .filter((e) => /^o:|first/.test(e.name))
          .map((e) => `${e.name.replace('o:', '')} ${(e.startTime / 1000).toFixed(2)}`)
          .join(', '),
      );
      const text = await page.evaluate(() =>
        document.body.innerText.replace(/\s+/g, ' ').slice(0, 90),
      );
      const shown = await page.evaluate(
        () => !!document.querySelector('.stage-canvas:not(.is-warming)'),
      );
      console.log(
        `\n== ${dist.split('/').at(-1)} ${path} ${visit}: scene ${shown}, "${text}"\n   ${m}`,
      );
      const count = {};
      for (const r of req.values())
        if (r.url.startsWith('http')) count[r.url] = (count[r.url] ?? 0) + 1;
      for (const r of [...req.values()]
        .filter((x) => x.url.startsWith('http'))
        .toSorted((x, y) => x.at - y.at))
        console.log(
          `   ${r.at.toFixed(2)} ${(r.first ?? NaN).toFixed(2)} ${(r.end ?? NaN).toFixed(2)} ${(r.cache ? 'cache' : (r.kb ?? 0).toFixed(1)).padStart(6)} ${String(r.status).padEnd(4)}${r.by.padEnd(8)}${r.pri.padEnd(9)}${short(r.url)}`,
        );
      // The browser asks for the page's icon again by itself when the address changes (the
      // chooser names its model there), from its cache: not a request of the page's.
      const twice = Object.entries(count)
        .filter(([u, n]) => n > 1 && !/\/favicon[^/]*$/.test(new URL(u).pathname))
        .map(([u]) => short(u));
      const bad = [...new Set(said)];
      if (twice.length) console.log('   TWICE ' + twice);
      if (bad.length) console.log('   SAID ' + bad.join('\n        '));
      if (twice.length || bad.length) failed++;
      await page.close();
    }
    await ctx.close();
  }
  stop(s);
}
await b.close();
console.log(failed ? `\n${failed} FAILED` : '\nclean');
process.exitCode = failed && !block ? 1 : 0;
