// How far did each frame of a fold move? Contact sheets of every step of every model from two
// checkouts, and per frame the pixels that differ:
//   node scripts/probes/frames.mjs <old checkout> [new checkout] [--models=cup,crane] [--steps=1-3]
//     [--out=shots/frames] [--frames=24] [--ports=5298,5299]
// For a change to the mesh, a pose or the paper's shader. The new checkout is this one unless named.
// The old one is `git worktree add --detach <folder> HEAD` with `node_modules` linked in; its models
// must be baked. Writes <out>/old and <out>/new, a picture a run of three steps, and <out>/frames.json
// (model, step, frame, pixels moved by more than 24 of 255, mean change, largest). It measures and
// does not judge: exits 1 only when a sheet fails to draw or a page reports an error. Five
// seconds a sheet and side.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../../src/engine/compile.ts';
import { catalog } from '../../src/models/index.ts';
import { devServer, launch, readArgs, usage } from './lib.mjs';

/** Steps a sheet: a taller page outgrows what the browser can draw. */
const RUN = 3;
/** The sheet's cell, CSS px wide with its gap, and the page's own margin. */
const CELL = 246;
const EDGE = 6;
/** A pixel has moved when a channel differs by more than this, of 255. */
const MOVED = 24;

const here = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const { rest, flag } = readArgs();
if (!rest[0])
  usage(
    'frames.mjs <old checkout> [new checkout] [--models=] [--steps=] [--out=] [--frames=] [--ports=]',
  );
const [oldPort, newPort] = flag('ports', '5298,5299').split(',').map(Number);
const sides = [
  { name: 'old', checkout: resolve(rest[0]), port: oldPort },
  { name: 'new', checkout: resolve(rest[1] ?? here), port: newPort },
];
const out = resolve(here, flag('out', 'shots/frames'));
const FRAMES = Number(flag('frames', '24'));
const models = flag('models')?.split(',');
const [from, to] = flag('steps', '1-999').split('-').map(Number);

const runs = [];
for (const entry of catalog) {
  if (models && !models.includes(entry.id)) continue;
  const { definition, meta } = await entry.load();
  const last = Math.min(compile(definition, meta).steps.length, to ?? from);
  for (let a = from; a <= last; a += RUN)
    runs.push({ model: entry.id, a, z: Math.min(last, a + RUN - 1) });
}
if (!runs.length) throw new Error('no such model or step');

const browser = await launch();
const shots = new Map();
const cells = new Map();
const report = [];
let bad = 0;
let server;
try {
  // One server at a time: two that share node_modules share Vite's cache of dependencies.
  for (const { name, checkout, port } of sides) {
    mkdirSync(join(out, name), { recursive: true });
    server = await devServer(checkout, port);
    for (const { model, a, z } of runs) {
      const key = `${model}-${a}-${z}`;
      const width = FRAMES * CELL + EDGE;
      const page = await browser.newPage({ viewport: { width, height: 1000 } });
      const problem = (text) => {
        bad++;
        console.log(`BAD ${key} ${name}: ${text}`);
      };
      page.on('console', (m) => m.type() === 'error' && problem(m.text()));
      page.on('pageerror', (e) => problem(String(e)));
      await page.goto(`${server.base}/lab/sheet?model=${model}&steps=${a}-${z}&frames=${FRAMES}`);
      await page.waitForSelector('body[data-sheet-ready]', { timeout: 180_000 });
      const height = await page.evaluate(() =>
        Math.ceil(document.querySelector('.sheet').scrollHeight),
      );
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(2500);
      const sheet = page.locator('.sheet');
      const box = await sheet.boundingBox();
      shots.set(`${name} ${key}`, await sheet.screenshot({ path: join(out, name, `${key}.png`) }));
      cells.set(
        key,
        await page.evaluate(
          (o) =>
            [...document.querySelectorAll('.sheet-view')].map((v) => {
              const r = v.getBoundingClientRect();
              return [r.x - o.x, r.y - o.y, r.width, r.height].map(Math.round);
            }),
          box,
        ),
      );
      await page.close();
    }
    server.stop();
    server = undefined;
    console.log(`${name}: ${runs.length} sheets`);
  }
  const page = await browser.newPage();
  for (const { model, a, z } of runs) {
    const key = `${model}-${a}-${z}`;
    const stats = await page.evaluate(
      async ({ urls, boxes, moved }) => {
        const [p, q] = await Promise.all(
          urls.map(async (url) => {
            const i = new Image();
            i.src = url;
            await i.decode();
            const g = new OffscreenCanvas(i.width, i.height).getContext('2d');
            g.drawImage(i, 0, 0);
            return g;
          }),
        );
        return boxes.map((box) => {
          const x = p.getImageData(...box).data;
          const y = q.getImageData(...box).data;
          let [count, sum, most] = [0, 0, 0];
          for (let i = 0; i < x.length; i += 4) {
            const d = Math.max(...[0, 1, 2].map((c) => Math.abs(x[i + c] - y[i + c])));
            sum += d;
            if (d > moved) count++;
            if (d > most) most = d;
          }
          return { moved: count, mean: Number((sum / (x.length / 4)).toFixed(3)), most };
        });
      },
      {
        urls: sides.map(
          ({ name }) => `data:image/png;base64,${shots.get(`${name} ${key}`).toString('base64')}`,
        ),
        boxes: cells.get(key),
        moved: MOVED,
      },
    );
    if (stats.length !== (z - a + 1) * FRAMES) {
      bad++;
      console.log(`BAD ${key}: ${stats.length} frames, not ${(z - a + 1) * FRAMES}`);
    }
    stats.forEach((s, k) =>
      report.push({ model, step: a + Math.floor(k / FRAMES), frame: k % FRAMES, ...s }),
    );
    const worst = report.slice(-stats.length).toSorted((x, y) => y.moved - x.moved)[0];
    console.log(
      `${key.padEnd(22)} ${stats.filter((s) => s.most > 0).length} of ${stats.length} frames differ; most pixels moved ${worst.moved} (step ${worst.step}, frame ${worst.frame}); largest mean change ${Math.max(...stats.map((s) => s.mean))}`,
    );
  }
} finally {
  await browser.close();
  server?.stop();
}
writeFileSync(join(out, 'frames.json'), JSON.stringify(report));
process.exitCode = bad ? 1 : 0;
