// Does the tutorial's card fit every screen? Every step of the crane and the cup, or of the published
// models named by --models, and their finish, with Help closed, open and "Step through" pressed, on
// a build made for the root:
//   node scripts/probes/card-layout.mjs <build> [--json=<file>]
//     [--models=crane,cup] [--sizes=393x670,402x714,390x844,750x292,844x390,1280x800]
// A line a size: controls cut or out of sight, targets under 44 px, the card over the top row, words
// not whole in sight, what scrolls, the card's heights and the sentence's lines. On a phone held
// sideways the words may scroll; anywhere else that is a fault. Exits 1 on a fault. About a minute.
import { readFileSync, writeFileSync } from 'node:fs';
import { buildFolder, launch, readArgs, serveBuild, sizesOf } from './lib.mjs';

const { rest: given, flag } = readArgs();
const dist = buildFolder(
  given[0],
  'card-layout.mjs <build> [--models=] [--sizes=] [--json=<file>]',
);
const sizes = sizesOf(flag('sizes', '393x670,402x714,390x844,750x292,844x390,1280x800'));
/** Each published model's number of steps, as the bake wrote it. */
const STEPS = JSON.parse(
  readFileSync(new URL('../../src/models/steps.json', import.meta.url), 'utf8'),
);
/** The models walked: the longest one and the first, unless others are named. */
const models = flag('models', 'crane,cup').split(',');
const unknown = models.filter((m) => !Object.hasOwn(STEPS, m));
if (unknown.length) {
  console.error(`not a published model: ${unknown.join(', ')}`);
  process.exit(2);
}
const jobs = models.flatMap((m) => Array.from({ length: STEPS[m] }, (_, i) => [m, i + 1]));
const { base, stop } = await serveBuild(dist);
const br = await launch();
const out = [];
/** Runs in the page: what the card and its controls look like now. */
const read = () => {
  const card = document.querySelector('.tutorial-card'),
    words = document.querySelector('.tutorial-words'),
    top = document.querySelector('.tutorial-top').getBoundingClientRect();
  const C = card.getBoundingClientRect();
  const W = words.getBoundingClientRect();
  // Sent to the page whole, so it cannot lean on anything outside.
  // oxlint-disable-next-line unicorn/consistent-function-scoping
  const shown = (e) => {
    const r = e.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      !e.closest('[inert]') &&
      !e.closest('.visually-hidden') &&
      getComputedStyle(e).visibility !== 'hidden'
    );
  };
  const targets = [...document.querySelectorAll('.tutorial button, .tutorial a, .tutorial input')]
    .filter(shown)
    .map((e) => {
      const r = e.getBoundingClientRect();
      return {
        n: (e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 16),
        w: Math.round(r.width),
        h: Math.round(r.height),
        cut:
          r.bottom > innerHeight + 0.5 ||
          r.right > innerWidth + 0.5 ||
          r.left < -0.5 ||
          r.top < -0.5 ||
          (card.contains(e) &&
            e.type !== 'range' &&
            (r.bottom > C.bottom + 0.5 || r.right > C.right + 0.5 || r.left < C.left - 0.5)),
      };
    });
  const whole = [...words.querySelectorAll('.tutorial-live > *')].filter(shown).every((e) => {
    const r = e.getBoundingClientRect();
    return r.top >= W.top - 0.5 && r.bottom <= W.bottom + 0.5;
  });
  const s = document.querySelector('.tutorial-instruction');
  return {
    h: Math.round(C.height),
    scrolls: words.scrollHeight > words.clientHeight + 1,
    whole,
    targets,
    overTop: C.top < top.bottom && C.left < top.right && C.right > top.left,
    fin: !!document.querySelector('.tutorial-finished'),
    lines: s
      ? Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight))
      : 0,
    help: !!document.querySelector('.tutorial-help[data-open]'),
  };
};
await Promise.all(
  Array.from({ length: 3 }, async () => {
    const ctx = await br.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: 'reduce',
    });
    const page = await ctx.newPage();
    while (jobs.length) {
      const [m, k] = jobs.shift();
      await page.goto(`${base}/fold/${m}?step=${k}&tier=low`);
      await page.locator('.tutorial-bar').waitFor({ timeout: 60000 });
      await page.waitForTimeout(700);
      for (const state of ['closed', 'open', 'part']) {
        if (state === 'open') {
          const h = page.locator('.tutorial-bar [aria-expanded=false]:not(:disabled)');
          if (!(await h.count())) break;
          await h.click();
          await page.waitForTimeout(300);
        }
        if (state === 'part') {
          const s = page.getByRole('button', { name: 'Step through' });
          if (!(await s.count())) break;
          await s.click();
          await page.waitForTimeout(200);
        }
        for (const [w, h] of sizes) {
          await page.setViewportSize({ width: w, height: h });
          await page.waitForTimeout(120);
          out.push({ m, k, state, size: `${w}x${h}`, ...(await page.evaluate(read)) });
        }
        await page.setViewportSize({ width: 1280, height: 800 });
      }
    }
  }),
);
await br.close();
stop();
out.sort((a, b) => a.m.localeCompare(b.m) || a.k - b.k);
if (flag('json')) writeFileSync(flag('json'), JSON.stringify(out));
/** `crane 12h`: the step with Help open (`p`: stepping through); `F` is the finish. */
const id = (o) =>
  `${o.m} ${o.k}${o.state === 'closed' ? '' : o.state === 'open' ? 'h' : 'p'}${o.fin ? 'F' : ''}`;
let bad = 0;
for (const [w, h] of sizes) {
  const s = `${w}x${h}`;
  const rs = out.filter((o) => o.size === s);
  const cut = rs.filter((o) => o.targets.some((t) => t.cut));
  const small = new Map();
  for (const o of rs)
    for (const t of o.targets) if (t.w < 44 || t.h < 44) small.set(`${t.n} ${t.w}x${t.h}`, 1);
  const hid = rs.filter((o) => !o.whole);
  const scr = rs.filter((o) => o.scrolls);
  const over = rs.filter((o) => o.overTop);
  const hs = (st) =>
    [...new Set(rs.filter((o) => o.state === st).map((o) => o.h))]
      .toSorted((a, b) => a - b)
      .join(',');
  const sideways = h < 500 && w > h;
  if (cut.length || small.size || over.length || (!sideways && (hid.length || scr.length))) bad++;
  console.log(
    `${s}: ${rs.length} states | cut: ${
      cut
        .map(
          (o) =>
            id(o) +
            ':' +
            o.targets
              .filter((t) => t.cut)
              .map((t) => t.n)
              .join('+'),
        )
        .join('; ') || 'none'
    } | under 44: ${[...small.keys()].join('; ') || 'none'} | card over the top row: ${over.map(id).join(', ') || 'none'} | words not whole in sight: ${hid.map(id).join(', ') || 'none'} | scrolls: ${scr.map(id).join(', ') || 'none'} | heights closed ${hs('closed')} open ${hs('open')} | lines ${[...new Set(rs.map((o) => o.lines))].toSorted().join(',')}`,
  );
}
process.exitCode = bad ? 1 : 0;
