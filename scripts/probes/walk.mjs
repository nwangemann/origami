// Does the one canvas survive every way through the pages? Walks a build as a visitor does, and as
// an impatient one does, by its links, Back and Forward and the address:
//   node scripts/probes/walk.mjs <build> [<new build>] [--motion] [--only=<part of a way's name>]
//     [--size=1280x800] [--shots=<folder>]
// A line a way: canvases at its end and the most at once (one of each wanted), WebGL contexts made
// (one), whether the scene shows, whether the paper's code came before the first draw, page errors.
// With two builds the page each way ends on is also compared at rest, in differing color values.
// Reduced motion unless --motion, which compares no pictures. Exits 1 on a BAD line or any
// difference. A minute for two builds.
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { SHOWN, buildFolder, launch, readArgs, serveBuild, sizesOf } from './lib.mjs';

const LINE = 'walk.mjs <build> [<new build>] [--motion] [--only=] [--size=] [--shots=]';
const { rest: given, flag, has } = readArgs();
const builds = given.map((d) => buildFolder(d, LINE));
if (!builds.length || builds.length > 2) buildFolder(undefined, LINE);
const motion = has('motion');
const only = flag('only', '');
const [[width, height]] = sizesOf(flag('size', '1280x800'));
const out = flag('shots');
if (out) mkdirSync(out, { recursive: true });
/** The chunks a scene is made of: held back, a page is left before its scene has come. */
const SCENE = /\/(LandingScene|ChooserScene|TutorialScene|Stage|PaperMesh|three)-[^/]*\.js$/;
/** Ways walked at once. */
const JOBS = 4;

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** To an address of the site without a load, as the browser's own history goes there. */
const address = (p, to) =>
  p.evaluate((path) => {
    history.pushState(null, '', path);
    dispatchEvent(new PopStateEvent('popstate'));
  }, to);

/** Each way, by name: its steps, and how long the scene's code is held back, ms. */
const WAYS = [
  ['landing', ({ go }) => go('/')],
  ['crane', ({ go }) => go('/fold/crane')],
  ['cup', ({ go }) => go('/fold/cup')],
  [
    'garden, crane, garden, cup',
    async ({ go, shown, fold, garden }) => {
      await go('/');
      await shown();
      await fold('Crane');
      await shown();
      await garden();
      await shown();
      await fold('Cup');
    },
  ],
  [
    'back and forward, waited',
    async ({ p, go, shown, fold }) => {
      await go('/');
      await shown();
      await fold('Crane');
      await shown();
      for (const turn of ['goBack', 'goForward', 'goBack', 'goForward']) {
        await p[turn]();
        await shown();
      }
    },
  ],
  [
    'back and forward, at once',
    async ({ p, go, shown, fold }) => {
      await go('/');
      await shown();
      await fold('Crane');
      await p.evaluate(async () => {
        for (let i = 0; i < 6; i++) {
          history.go(i % 2 ? 1 : -1);
          await new Promise((ok) => setTimeout(ok, i * 25));
        }
      });
    },
  ],
  [
    'fast clicks',
    async ({ go, shown, fold, garden }) => {
      await go('/');
      await shown();
      for (const name of ['Crane', 'Cup', 'Crane']) {
        await fold(name);
        await garden();
      }
      await fold('Cup');
    },
  ],
  [
    'fast clicks, from a cold page',
    async ({ go, garden, fold }) => {
      await go('/fold/crane');
      await garden();
      await fold('Cup');
    },
    400,
  ],
  [
    'left before the scene came: crane',
    async ({ go, garden }) => {
      await go('/fold/crane');
      await wait(500);
      await garden();
    },
    1500,
  ],
  [
    'left before the scene came: garden',
    async ({ p, go, garden }) => {
      await go('/fold/cup');
      await wait(300);
      await garden();
      await wait(200);
      await p.goBack();
    },
    1500,
  ],
  [
    'left and back before it came',
    async ({ p, go, garden }) => {
      await go('/fold/crane');
      await wait(300);
      await garden();
      for (const turn of ['goBack', 'goForward', 'goBack']) {
        await wait(100);
        await p[turn]();
      }
    },
    1500,
  ],
  [
    'crane to cup by address',
    async ({ p, go, shown }) => {
      await go('/fold/crane');
      await shown();
      await address(p, '/fold/cup');
    },
  ],
  [
    'finished crane, chooser, finished cicada',
    async ({ p, go, shown }) => {
      await go('/fold/crane?step=23');
      await shown();
      await p.locator('.tutorial-ways .ctl-main').click();
      await shown();
      await address(p, '/fold/cicada?step=9');
    },
  ],
  [
    'left with the paper in the hand',
    async ({ p, go, shown }) => {
      await go('/choose?model=crane');
      await shown();
      await wait(1500);
      await p.mouse.move(width / 2, height / 2);
      await p.mouse.down();
      await p.mouse.move(width / 2 + 160, height / 2 + 40, { steps: 6 });
      await address(p, '/fold/cup');
      await p.mouse.up();
      await shown();
      await address(p, '/choose?model=crane');
    },
  ],
];

const b = await launch();
let bad = 0;

async function walk(base, build, [name, steps, slow = 0]) {
  const c = await b.newContext({
    viewport: { width, height },
    reducedMotion: motion ? 'no-preference' : 'reduce',
  });
  const p = await c.newPage();
  p.setDefaultTimeout(20_000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e).slice(0, 120)));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 120)));
  if (slow) {
    await p.route(SCENE, async (route) => {
      await wait(slow);
      await route.continue().catch(() => {});
    });
  }
  await p.addInitScript(() => {
    window.walk = { most: 0, contexts: 0 };
    const real = HTMLCanvasElement.prototype.getContext;
    const seen = new WeakSet();
    HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
      if (/webgl/.test(kind) && this.isConnected && !seen.has(this)) {
        seen.add(this);
        window.walk.contexts++;
      }
      return real.call(this, kind, ...a);
    };
    const look = () => {
      const now = document.querySelectorAll('canvas:not(.camera-fade)').length;
      window.walk.most = Math.max(window.walk.most, now);
      requestAnimationFrame(look);
    };
    look();
  });
  const go = (path) =>
    p.goto(`${base}${path}${path.includes('?') ? '&' : '?'}tier=high`, { waitUntil: 'commit' });
  const shown = () =>
    p
      .waitForFunction(
        (sel) => {
          const canvas = document.querySelector(`main ${sel} canvas`);
          return canvas !== null && canvas.style.visibility !== 'hidden';
        },
        SHOWN,
        { timeout: 30_000 },
      )
      .then(
        () => true,
        () => false,
      );
  /** From the garden into a model's fold: Begin, its name in the chooser, the way in. */
  const fold = async (model) => {
    await p.getByRole('button', { name: 'Begin' }).click();
    await p.getByRole('button', { name: new RegExp(`^${model}(,|$)`) }).click();
    await p.locator('.chooser-commit .ctl-main').click();
    await p.waitForURL(/\/fold\//);
  };
  const garden = async () => {
    await p.locator('.tutorial-link').click();
    await p.getByRole('button', { name: 'Begin' }).waitFor();
  };
  let said = '';
  try {
    await steps({ p, go, shown, fold, garden });
  } catch (e) {
    said = `not walked: ${String(e).split('\n')[0]}`;
  }
  const stands = await shown();
  await wait(4500);
  await p.mouse.move(1, 1);
  const end = await p.evaluate(() => {
    const [paper, drawn] = ['o:paper-chunk', 'o:first-draw'].map(
      (mark) => performance.getEntriesByName(mark)[0]?.startTime,
    );
    return {
      canvases: document.querySelectorAll('canvas:not(.camera-fade)').length,
      ...window.walk,
      paperFirst: paper <= drawn,
      path: location.pathname + location.search,
    };
  });
  const good =
    !said &&
    stands &&
    end.canvases === 1 &&
    end.most === 1 &&
    end.contexts === 1 &&
    end.paperFirst &&
    !errors.length;
  if (!good) bad++;
  console.log(
    `${basename(build)} ${good ? 'ok ' : 'BAD'} ${name.padEnd(41)} canvases ${end.canvases}, most ${end.most}, contexts ${end.contexts}, shown ${stands}, paper first ${end.paperFirst}, at ${end.path}`,
    said,
    errors.slice(0, 2).join(' | '),
  );
  const picture = await p.screenshot();
  await c.close();
  return picture;
}

const ways = WAYS.filter(([name]) => name.includes(only));
if (!ways.length) {
  console.error(`no way holds "${only}"`);
  bad++;
}
const pictures = [];
for (const d of builds) {
  const { base, stop } = await serveBuild(d);
  const shots = new Map();
  pictures.push(shots);
  const queue = ways.slice();
  await Promise.all(
    Array.from({ length: JOBS }, async () => {
      for (let way = queue.shift(); way; way = queue.shift()) {
        shots.set(way[0], await walk(base, d, way));
      }
    }),
  );
  stop();
}
if (out) {
  for (const [i, shots] of pictures.entries()) {
    for (const [name, png] of shots) {
      writeFileSync(join(out, `${name.replaceAll(/\W+/g, '-')}-${i ? 'new' : 'old'}.png`), png);
    }
  }
}
if (pictures.length === 2 && !motion) {
  const p = await b.newPage();
  for (const [name, png] of pictures[0]) {
    const [values, most] = await p.evaluate(
      async (both) => {
        const [x, y] = await Promise.all(
          both.map(async (src) => {
            const i = new Image();
            i.src = src;
            await i.decode();
            const g = new OffscreenCanvas(i.width, i.height).getContext('2d');
            g.drawImage(i, 0, 0);
            return g.getImageData(0, 0, i.width, i.height).data;
          }),
        );
        let n = 0;
        let m = 0;
        for (let j = 0; j < x.length; j++) {
          const off = Math.abs(x[j] - y[j]);
          if (off) n++;
          m = Math.max(m, off);
        }
        return [n, m];
      },
      [png, pictures[1].get(name)].map((x) => `data:image/png;base64,${x.toString('base64')}`),
    );
    if (values) bad++;
    console.log(`${name.padEnd(41)} ${values} values differ, most ${most}`);
  }
}
await b.close();
process.exitCode = bad ? 1 : 0;
