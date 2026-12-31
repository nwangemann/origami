// What does a visitor see while the first page loads? A filmstrip a build, side by side on one
// picture, from the compositor's own frames, which keep coming while the main thread is busy:
//   node scripts/probes/filmstrip.mjs <out.png> <label=build> [<label=build> ...] [--profile=low]
//     [--size=390x844] [--seen] [--n=12] [--after=3200] [--query=tier=high]
// The builds are made for the root. --seen arrives as someone who has seen the crane fold. Each row
// says when the scene showed, how many frames were drawn and the longest stretch without one, and has
// the time under each picture. --after is how long it films past that moment, ms. It measures and
// does not judge; exits 1 when a scene never shows. Fifteen seconds a build.
import { writeFileSync } from 'node:fs';
import {
  SEEN_KEY,
  buildFolder,
  launch,
  readArgs,
  serveBuild,
  sizesOf,
  slow,
  usage,
} from './lib.mjs';

/** A gap between two of the page's frames that counts as frozen, ms. */
const FROZEN_MS = 150;
const LINE =
  'filmstrip.mjs <out.png> <label=build> ... [--profile=] [--size=] [--seen] [--n=] [--after=] [--query=]';
const { rest, flag, has } = readArgs();
const [out, ...named] = rest;
if (!out || !named.length || named.some((r) => !r.includes('='))) usage(LINE);
const builds = named.map((r) => {
  const cut = r.indexOf('=');
  return { label: r.slice(0, cut), dist: buildFolder(r.slice(cut + 1), LINE) };
});
const [width, height] = sizesOf(flag('size', '390x844'))[0];
const N = Number(flag('n', '12'));
const AFTER = Number(flag('after', '3200'));
const query = flag('query', '');

const browser = await launch();
/** Loads the first page of one build and picks N frames, evenly spaced in time. */
async function film({ label, dist }) {
  const { base, stop } = await serveBuild(dist, { gzip: true });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  try {
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await slow(cdp, flag('profile', 'low'));
    if (has('seen')) await page.addInitScript((k) => localStorage.setItem(k, '1'), SEEN_KEY);
    await page.addInitScript((frozen) => {
      window.gaps = [];
      let last = 0;
      const tick = (t) => {
        if (last && t - last > frozen) window.gaps.push([Math.round(last), Math.round(t)]);
        last = t;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, FROZEN_MS);
    const frames = [];
    cdp.on('Page.screencastFrame', (f) => {
      frames.push({ t: f.metadata.timestamp * 1000, data: f.data });
      cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
    await page.goto(`${base}/${query && `?${query}`}`, { waitUntil: 'commit' });
    await page.waitForFunction(
      () => performance.getEntriesByName('o:stage-shown').length > 0,
      null,
      { timeout: 90_000 },
    );
    await page.waitForTimeout(AFTER);
    await cdp.send('Page.stopScreencast');
    const seen = await page.evaluate(() => ({
      origin: performance.timeOrigin,
      shown: performance.getEntriesByName('o:stage-shown')[0].startTime,
      gaps: window.gaps,
    }));
    for (const f of frames) f.t -= seen.origin;
    const end = seen.shown + AFTER;
    const strip = Array.from({ length: N }, (_, i) => {
      const t = (end * (i + 0.5)) / N;
      return { t, data: (frames.findLast((f) => f.t <= t) ?? frames[0]).data };
    });
    const [longest] = seen.gaps.toSorted((a, b) => b[1] - b[0] - (a[1] - a[0]));
    const text = `${label}: scene shown at ${(seen.shown / 1000).toFixed(1)} s; ${frames.length} frames drawn; ${longest ? `longest without one of the page's own ${longest[1] - longest[0]} ms, at ${(longest[0] / 1000).toFixed(1)} s` : 'never frozen'}`;
    console.log(text);
    return { text, strip };
  } finally {
    await ctx.close();
    stop();
  }
}

try {
  const rows = [];
  for (const build of builds) rows.push(await film(build));
  const cell = Math.floor(1560 / N);
  const figure = (f) =>
    `<figure style="margin:0"><img width="${cell - 3}" src="data:image/jpeg;base64,${f.data}"><figcaption style="font-size:11px;color:#555">${(f.t / 1000).toFixed(1)} s</figcaption></figure>`;
  const sheet = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await sheet.setContent(
    `<body style="margin:12px;background:#fff;font:13px system-ui">${rows
      .map(
        (r) =>
          `<div style="margin:6px 0 2px">${r.text}</div><div style="display:flex;gap:3px">${r.strip.map(figure).join('')}</div>`,
      )
      .join('')}</body>`,
  );
  writeFileSync(out, await sheet.locator('body').screenshot());
} finally {
  await browser.close();
}
