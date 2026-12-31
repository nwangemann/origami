// Does every way a page can fail end in words and a way on? Breaks each for real on a build made for
// the root, on the landing and the crane, and on addresses that do not exist:
//   node scripts/probes/failures.mjs <build> [--only=<part of a case's name>]
//     [--sizes=393x670,1280x800] [--jobs=5] [--shots=<folder>]
// Files that answer 404, late, never or cut; no WebGL; a renderer or a frame that throws; a lost
// context; no script. Not covered: being offline, Safari, and a site in a folder (hosting.mjs).
// A line a case: what is read, whether the scene shows, how often the broken file was asked for,
// whether Tab reaches "Try again" and whether it works, where the note lies. Exits 1 on a BAD line,
// also when a case's file name matches nothing the page asks for. About three minutes.
// --jobs=1 also judges that a page which needs no waiting line never shows one.
import { mkdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { TYPES, buildFolder, launch, readArgs, serveBuild, sizesOf } from './lib.mjs';

const { rest: given, flag } = readArgs();
const dist = buildFolder(
  given[0],
  'failures.mjs <build> [--only=] [--sizes=] [--jobs=] [--shots=]',
);
const out = flag('shots');
if (out) mkdirSync(out, { recursive: true });
const SIZES = sizesOf(flag('sizes', '393x670,1280x800'));
const JOBS = Number(flag('jobs', '5'));
const only = flag('only');
const { base, stop } = await serveBuild(dist);
const b = await launch();
const SCENE = 'LandingScene-|TutorialScene-|Stage-|PaperMesh-|three-';
const GARDEN = 'The garden did not load. Try again, or check your connection',
  PAGE = 'The page did not load. Try again, or check your connection',
  ENTRY = 'The page did not load. Try again',
  DRAWN = 'The garden could not be drawn',
  SLOW = 'This is taking a while';
// A case: how it is broken (fault on files matching `file`), what must be read (`says`), whether the scene must show.
const noGl = () => {
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
    return /webgl/.test(kind) ? null : real.call(this, kind, ...a);
  };
};
const throwGl = () => {
  const real = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
    if (/webgl/.test(kind) && a[0]) throw new Error('broken on purpose');
    return real.call(this, kind, ...a);
  };
};
const throwDraw = (now) =>
  new Function(
    `window.probeBreak = ${now}; for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const real = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function (...a) { if (window.probeBreak) throw new Error('broken on purpose'); return real.apply(this, a); }; }`,
  );
const chunks = (path) => [
  path === '/' ? 'LandingScene-' : 'TutorialScene-',
  'Stage-',
  'PaperMesh-',
  'three-',
  ...(path === '/' ? [] : ['Tutorial-']),
];
const cases = (path) => [
  { name: 'nothing broken', shown: true },
  ...chunks(path).map((c) => ({
    name: `404 once ${c}`,
    file: c,
    fault: '404',
    once: true,
    shown: true,
    asked: 2,
  })),
  ...chunks(path).map((c) => ({
    name: `404 always ${c}`,
    file: c,
    fault: '404',
    says: c === 'Tutorial-' ? PAGE : GARDEN,
    again: true,
    asked: 2,
    errors: 1,
  })),
  { name: 'slow scene 4 s', file: SCENE, fault: 'slow', ms: 4000, shown: true, sign: true },
  {
    name: 'never answers Stage-',
    file: 'Stage-',
    fault: 'hang',
    says: SLOW,
    again: true,
    waitMs: 21500,
    sign: true,
  },
  {
    name: 'never answers motions',
    file: 'crane\\.baked',
    fault: 'hang',
    says: SLOW,
    again: true,
    waitMs: 21500,
    sign: true,
    card: true,
    motion: true,
  },
  {
    name: 'never answers framing',
    file: 'crane\\.frame',
    fault: 'hang',
    shown: true,
    waitMs: 12500,
    sign: true,
  },
  {
    name: 'cut JSON motions',
    file: 'crane\\.baked',
    fault: 'cut',
    motion: true,
    says: path === '/' ? GARDEN : 'This model could not be opened',
    again: true,
  },
  {
    name: '404 motions',
    file: 'crane\\.baked',
    fault: '404',
    motion: true,
    says: path === '/' ? GARDEN : 'This model could not be opened',
    again: true,
  },
  // The garden's crane at rest comes from its own file: without its motions it stands there and nothing is said, until it is asked to fold.
  ...(path === '/'
    ? [
        { name: 'at rest, 404 motions', file: 'crane\\.baked', fault: '404', shown: true },
        {
          name: 'watch, 404 motions',
          file: 'crane\\.baked',
          fault: '404',
          motion: true,
          seen: true,
          watch: true,
          shown: true,
          says: GARDEN,
          again: true,
        },
        {
          name: 'watch, motions never answer',
          file: 'crane\\.baked',
          fault: 'hang',
          motion: true,
          seen: true,
          watch: true,
          shown: true,
          says: SLOW,
          again: true,
          sign: true,
          watchMs: 21500,
        },
      ]
    : []),
  { name: 'cut JSON framing', file: 'crane\\.frame', fault: 'cut', shown: true },
  { name: '404 framing', file: 'crane\\.frame', fault: '404', shown: true },
  {
    name: '404 model scripts',
    file: 'model-',
    fault: '404',
    says: path === '/' ? GARDEN : 'This model could not be opened',
    again: true,
  },
  {
    name: 'no WebGL',
    init: noGl,
    says: 'This browser cannot draw the paper',
    errors: 1,
    card: true,
  },
  {
    name: 'error thrown in the scene',
    init: throwGl,
    says: DRAWN,
    not: 'connection',
    again: true,
    stays: true,
    errors: 1,
    card: true,
  },
  {
    name: 'error thrown in every frame',
    init: throwDraw(true),
    says: DRAWN,
    not: 'connection',
    again: true,
    stays: true,
    errors: 2,
    card: true,
  },
  {
    name: 'error thrown in a later frame',
    init: throwDraw(false),
    breakLater: true,
    says: DRAWN,
    not: 'connection',
    again: true,
    stays: true,
    errors: 2,
    card: true,
  },
  { name: 'context lost and restored', lose: true, shown: true },
  {
    name: '404 entry script',
    file: 'index-',
    fault: '404',
    says: ENTRY,
    not: 'connection',
    again: true,
  },
  {
    name: 'cut entry script',
    file: 'index-',
    fault: 'cut',
    says: ENTRY,
    not: 'connection',
    again: true,
    errors: 1,
  },
  { name: 'no script', noJs: true, says: 'This page needs JavaScript' },
];
const ADDRESSES = [
  ['/about', 'There is no page at this address'],
  ['/nope', 'There is no page at this address'],
  ['/lab', 'There is no page at this address'],
  ['/fold/crane/more', 'There is no page at this address'],
  ['/fold/nope', 'There is no model by that name'],
];
let bad = 0;
const lines = [];
const slug = (t) =>
  t
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
async function run([w, h], path, c) {
  const ctx = await b.newContext({
    viewport: { width: w, height: h },
    reducedMotion: c.motion ? 'no-preference' : 'reduce',
    javaScriptEnabled: !c.noJs,
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e).slice(0, 80)));
  let broken = !!c.file,
    asked = 0;
  const refused = new Set();
  const re = c.file ? new RegExp(c.file) : null;
  if (re)
    await ctx.route(
      (u) => re.test(u.pathname),
      async (route) => {
        const u = new URL(route.request().url()).pathname;
        asked++;
        if (!broken || (c.once && refused.has(u))) return route.continue();
        refused.add(u);
        if (c.fault === '404') return route.fulfill({ status: 404, body: '' });
        if (c.fault === 'slow') {
          await new Promise((ok) => setTimeout(ok, c.ms));
          return route.continue();
        }
        if (c.fault === 'hang') return; // never answered
        if (c.fault === 'cut') {
          const body = readFileSync(join(dist, u));
          return route.fulfill({
            status: 200,
            contentType: TYPES[extname(u)],
            body: body.subarray(0, Math.floor(body.length / 2)),
          });
        }
      },
    );
  if (c.init) await p.addInitScript(c.init);
  if (c.seen) await p.addInitScript(() => localStorage.setItem('origami:v1:seen', '1'));
  // The waiting line: seen at all, and its opacity sampled every frame, to catch a flash (shown, hidden, shown).
  if (!c.noJs)
    await p.addInitScript(() => {
      window.probeSign = [];
      const tick = () => {
        const e = document.querySelector('.wait-sign');
        const v = e
          ? +getComputedStyle(e).opacity * (getComputedStyle(e).visibility === 'visible' ? 1 : 0)
          : 0;
        const l = window.probeSign;
        if (!l.length || l[l.length - 1][1] !== v > 0)
          l.push([Math.round(performance.now()), v > 0]);
        requestAnimationFrame(tick);
      };
      tick();
    });
  await p.goto(base + path, { waitUntil: 'commit' });
  const shownNow = () =>
    p.evaluate(
      () =>
        !!document.querySelector('.stage-canvas:not(.is-warming) canvas') &&
        (!document.querySelector('.landing-stage') ||
          !!document.querySelector('.landing-stage.is-shown')),
    );
  const waitShown = (ms) =>
    p
      .waitForFunction(
        () =>
          !!document.querySelector('.stage-canvas:not(.is-warming) canvas') &&
          (!document.querySelector('.landing-stage') ||
            !!document.querySelector('.landing-stage.is-shown')),
        null,
        { timeout: ms },
      )
      .then(
        () => true,
        () => false,
      );
  let note = '';
  if (c.shown) {
    const ok = await waitShown((c.waitMs ?? 0) + 15000);
    if (!ok) note += ' NOT SHOWN';
    await p.waitForTimeout(800);
  } else await p.waitForTimeout(c.waitMs ?? 5000);
  if (c.watch) {
    await p.getByRole('button', { name: 'Watch the crane fold' }).click();
    await p.waitForTimeout(c.watchMs ?? 3000);
  }
  if (c.breakLater) {
    await waitShown(15000);
    await p.waitForTimeout(600);
    errors.length = 0;
    await p.evaluate(() => {
      window.probeBreak = true;
    });
    await p.mouse.move(100, 100);
    await p.mouse.down();
    await p.mouse.move(140, 120);
    await p.mouse.up();
    await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(2500);
  }
  if (c.lose) {
    // lost: the notice; restored: the scene, with no notice
    await p.evaluate(() => {
      const g = document.querySelector('.stage-canvas canvas').getContext('webgl2');
      window.probeContext = g.getExtension('WEBGL_lose_context');
      window.probeContext.loseContext();
    });
    await p.waitForTimeout(700);
    const lost = await p.evaluate(() => document.body.innerText);
    if (!lost.includes('The garden stopped drawing')) note += ' NO NOTICE WHEN LOST';
    if (out)
      await p.screenshot({
        path: join(out, `${w}x${h}-${slug(path) || 'landing'}-context-lost.png`),
      });
    await p.evaluate(() => window.probeContext.restoreContext());
    await p.waitForTimeout(1500);
    if ((await p.evaluate(() => document.body.innerText)).includes('The garden stopped'))
      note += ' NOTICE STAYS AFTER RESTORE';
  }
  const read = async () =>
    (c.noJs ? await p.locator('body').innerText() : await p.evaluate(() => document.body.innerText))
      .replace(/\s+/g, ' ')
      .trim();
  const kept = errors.length;
  const roles = c.noJs
    ? 0
    : await p.evaluate(
        () =>
          document.querySelectorAll(
            '.stage-note[role], .stage-note [role], .tutorial-notice [role]',
          ).length,
      );
  const words = await read();
  const shown = c.noJs ? false : await shownNow();
  const name = `${w}x${h}-${slug(path) || 'landing'}-${slug(c.name)}`;
  if (out) await p.screenshot({ path: join(out, name + '.png') });
  // Where the note lies: inside the picture, clear of the page's other words and controls.
  const fit = c.noJs
    ? 'n/a'
    : await p.evaluate(() => {
        const n = document.querySelector('.stage-note, .tutorial-notice p');
        if (!n) return 'none';
        const r = n.getBoundingClientRect();
        const inside =
          r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
        const hits = [
          ...document.querySelectorAll(
            '.tutorial-card, .tutorial-top, .landing-actions button:not([hidden]), .landing-title h1, .tutorial-toast, .reset-view',
          ),
        ]
          .filter((e) => {
            const q = e.getBoundingClientRect();
            return (
              q.width &&
              q.left < r.right &&
              q.right > r.left &&
              q.top < r.bottom &&
              q.bottom > r.top
            );
          })
          .map((e) => e.className || e.tagName);
        return (inside ? 'inside' : 'OUTSIDE') + (hits.length ? ' OVER ' + hits.join(',') : '');
      });
  // Over the live garden the line needs a sheet of its own: the dark stone may lie behind it.
  const sheet =
    !c.watch ||
    (await p.evaluate(() => {
      const n = document.querySelector('.stage-note');
      return !!n && getComputedStyle(n).backgroundColor !== 'rgba(0, 0, 0, 0)';
    }));
  const sign = c.noJs ? [] : await p.evaluate(() => window.probeSign ?? []);
  const seen = sign.filter((x) => x[1]).length;
  let tab = '-',
    again = '-';
  if (c.again) {
    // Tab reaches "Try again"; with the fault mended, it brings the scene
    tab = 'NO';
    for (let i = 0; i < 8; i++) {
      await p.keyboard.press('Tab');
      if (await p.evaluate(() => document.activeElement?.textContent === 'Try again')) {
        tab = 'yes';
        break;
      }
    }
    broken = false;
    errors.length = 0;
    if (tab === 'yes' && c.stays) again = 'offered';
    else if (tab === 'yes') {
      await p.keyboard.press('Enter');
      again =
        (await waitShown(20000)) &&
        (await p
          .waitForFunction(() => !document.querySelector('.stage-note'), null, { timeout: 5000 })
          .then(
            () => true,
            () => false,
          ))
          ? 'works'
          : 'FAILS';
    }
  }
  const card =
    c.card && path !== '/' ? (/Step \d+ of \d+/i.test(words) ? ' card kept' : ' CARD GONE') : '';
  const wrong =
    [
      c.says && !words.includes(c.says) ? `WANTED "${c.says}"` : '',
      c.not && words.includes(c.not) ? `SAYS "${c.not}"` : '',
      roles > 1 ? `ROLES ${roles}` : '',
      kept > (c.errors ?? 0) && c.again ? `ERRORS ${kept}` : '',
      !c.says &&
      /did not load|could not|cannot draw|stopped drawing|taking a while|failed/.test(words)
        ? 'UNWANTED NOTICE'
        : '',
      !!c.shown !== shown ? `SHOWN ${shown}` : '',
      words.length === 0 ? 'BLANK' : '',
      c.file && !asked ? 'BROKE NOTHING (no file of that name was asked for)' : '',
      c.asked && asked < c.asked ? `ASKED ${asked}` : '',
      (c.again ? 0 : errors.length) > (c.errors ?? 0) ? `ERRORS ${errors.join(' / ')}` : '',
      /OUTSIDE|OVER/.test(fit) ? fit : '',
      sheet ? '' : 'NO SHEET UNDER THE LINE',
      tab === 'NO' || again === 'FAILS' ? 'NO WAY ON' : '',
      c.sign && !seen ? 'NO SIGN' : '',
      !c.sign && seen && !c.waitMs && !c.again && JOBS === 1
        ? `SIGN SEEN ${JSON.stringify(sign)}`
        : '',
      !c.lose &&
      (seen > 1 || sign.some((x, i) => x[1] && sign[i + 1] && sign[i + 1][0] - x[0] < 600))
        ? `SIGN FLASHED ${JSON.stringify(sign)}`
        : '',
      /CARD GONE/.test(card) ? card : '',
    ]
      .filter(Boolean)
      .join('; ') + note;
  if (wrong) bad++;
  lines.push(
    `${w}x${h} ${path.padEnd(16)} ${c.name.padEnd(28)} ${wrong ? 'BAD' : 'ok '} shown ${String(shown).padEnd(5)} asked ${asked} sign ${seen ? `from ${sign.find((x) => x[1])[0]} ms` : 'never'} tab ${tab} again ${again} note ${fit}${card} | ${words.slice(0, 110)}${wrong ? ' <<< ' + wrong : ''}`,
  );
  await ctx.close();
}
const list = [];
for (const size of SIZES) {
  for (const path of ['/', '/fold/crane'])
    for (const c of cases(path))
      if (!only || c.name.includes(only)) list.push(() => run(size, path, c));
  for (const [path, says] of ADDRESSES)
    if (!only || 'unknown address'.includes(only))
      list.push(() => run(size, path, { name: 'unknown address', says }));
}
let next = 0;
await Promise.all(
  Array.from({ length: JOBS }, async () => {
    while (next < list.length) await list[next++]();
  }),
);
console.log(lines.toSorted().join('\n'));
console.log(bad ? `${bad} BAD of ${list.length}` : `all ${list.length} ok`);
await b.close();
stop();
process.exitCode = bad || !list.length ? 1 : 0;
