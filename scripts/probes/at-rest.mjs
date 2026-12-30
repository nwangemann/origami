// Does a change leave the paper at rest as it was? Opens finished models on an old and a new build,
// each in a fresh browser context with reduced motion, and counts what differs:
//   node scripts/probes/at-rest.mjs <old build> <new build> [--sizes=1280x800,390x844,844x390]
//     [--shots=<folder>]
// Prints which baked files each page asked for (+ marks one asked for after the first draw), then
// for each picture how many of its color values differ and by how much at most. Some pages also
// press Previous, at once and late. One build alone prints the files and errors. Exits 1 on any
// difference or page error. Four minutes for two builds.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SEEN_KEY, buildFolder, launch, readArgs, serveBuild } from './lib.mjs';

const LINE = 'at-rest.mjs <old build> <new build> [--sizes=] [--shots=]';
const { rest: given, flag } = readArgs();
const builds = given.map((d) => buildFolder(d, LINE));
if (!builds.length || builds.length > 2) buildFolder(undefined, LINE);
const sizes = flag('sizes', '1280x800,390x844,844x390').split(',');
const out = flag('shots');
if (out) mkdirSync(out, { recursive: true });
/** A baked file's ending, with the hash a build puts in it. */
const BAKED = /\.baked(-[0-9a-f]{8})?\.json$/;
const b = await launch();
const all = [];
let bad = 0;
for (const d of builds) {
  const { base, stop } = await serveBuild(d);
  const shots = {};
  all.push(shots);
  for (const size of sizes) {
    const [width, height] = size.split('x').map(Number);
    for (const [name, path, seen, key] of [
      ['landing', '/', true],
      ['crane', '/fold/crane?step=23'],
      ['cup', '/fold/cup?step=7'],
      ['cicada', '/fold/cicada?step=9'],
      ['helmet', '/fold/helmet?step=10'],
      ['crane-prev', '/fold/crane?step=23', false, 'ArrowLeft'],
      ['cup-prev', '/fold/cup?step=7', false, 'ArrowLeft'],
      ['crane-prev-late', '/fold/crane?step=23', false, 'late'],
    ]) {
      const c = await b.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      const p = await c.newPage();
      const errors = [];
      p.on('pageerror', (e) => errors.push(String(e)));
      p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      const asked = [];
      let shown = false;
      p.on('request', (r) => {
        const f = new URL(r.url()).pathname.split('/').at(-1);
        if (BAKED.test(f)) asked.push((shown ? '+' : '') + f.replace(BAKED, ''));
      });
      p.on('requestfailed', (r) => errors.push(`failed ${r.url()}`));
      if (seen) await p.addInitScript((k) => localStorage.setItem(k, '1'), SEEN_KEY);
      await p.goto(`${base}${path}${path.includes('?') ? '&' : '?'}tier=high`);
      await p.waitForFunction(() => performance.getEntriesByName('o:first-draw').length, null, {
        timeout: 30000,
      });
      shown = true;
      if (key === 'late') await p.waitForTimeout(3000);
      if (key) await p.keyboard.press('ArrowLeft');
      await p.waitForTimeout(key ? 6000 : 4000);
      await p.mouse.move(1, 1);
      shots[`${size}-${name}`] = await p.screenshot();
      if (size === sizes[0]) console.log(d.split('/').at(-1), name, asked.join(' '));
      if (errors.length) {
        bad++;
        console.log('ERRORS', size, name, errors.slice(0, 3));
      }
      await c.close();
    }
  }
  stop();
}
const p = await b.newPage();
const u = (x) => 'data:image/png;base64,' + x.toString('base64');
if (all.length === 2)
  for (const k of Object.keys(all[0])) {
    const r = await p.evaluate(
      async ([a, c]) => {
        const [x, y] = await Promise.all(
          [a, c].map(async (s) => {
            const i = new Image();
            i.src = s;
            await i.decode();
            const g = new OffscreenCanvas(i.width, i.height).getContext('2d');
            g.drawImage(i, 0, 0);
            return g.getImageData(0, 0, i.width, i.height).data;
          }),
        );
        let n = 0,
          m = 0;
        for (let j = 0; j < x.length; j++) {
          const e = Math.abs(x[j] - y[j]);
          if (e) n++;
          if (e > m) m = e;
        }
        return [n, m];
      },
      [u(all[0][k]), u(all[1][k])],
    );
    console.log(k.padEnd(28), r[0], 'values differ, most', r[1]);
    if (r[0]) bad++;
    if (out) {
      writeFileSync(join(out, `${k}-old.png`), all[0][k]);
      writeFileSync(join(out, `${k}-new.png`), all[1][k]);
    }
  }
await b.close();
process.exitCode = bad ? 1 : 0;
