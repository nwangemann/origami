// Does the site work without a connection, and is a release safe for those who have it kept?
//   node scripts/probes/offline.mjs <host folder> <host folder of another build> [base]
//     [--without=<host folder of a build with no worker>] [--shots=<folder>]
// The two builds must differ in the entry script and in the crane's motions. No connection means a
// server that drops every request, so the browser's own cache is as it is for a visitor. Exits 1 on
// a line that starts with BAD. A phone's screen, about a minute. The parts:
//  a. a visit to the garden and the crane; then, with no connection, every page, the crane, and
//     the icons and the manifest, asked for past the browser's own cache.
//  b. a release: the next page is the new one at once, and without a connection it is the new one whole.
//  c. a release under an open tab: the tab stays whole, with no connection and after a reload.
//  d. a release half arrived: a worker beside another build's page is refused, both ways round.
//  e. (--without) a release with no worker: online the site is that release.
import { existsSync, readdirSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { join } from 'node:path';
import { pagesServer } from '../pages-server.mjs';
import { NAMED_FILES } from '../../src/offline/named.ts';
import { SHOWN, buildFolder, launch, listen, readArgs, stop } from './lib.mjs';

const LINE = 'offline.mjs <host folder> <another build> [base] [--without=] [--shots=]';
const { rest: given, flag } = readArgs();
const BASE = given[2] ?? '/origami/';
const WITHOUT = flag('without');
const SHOTS = flag('shots');
const [A, B, C] = [given[0], given[1], WITHOUT].map((root, i) => {
  if (i === 2 && !root) return null;
  buildFolder(root && join(root, BASE), LINE);
  const files = ['assets', 'models'].flatMap((d) =>
    readdirSync(join(root, BASE, d)).map((f) => `${BASE}${d}/${f}`),
  );
  return { name: 'ABC'[i], root, files: new Set(files), server: null };
});

let bad = 0;
const say = (ok, line) => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${line}`);
};

/** What the host holds now: a build, or null for no connection; and where `sw.js` comes from. */
let site = A;
let worker = null;
const front = createServer((req, res) => {
  const from = req.url.endsWith('/sw.js') ? (worker ?? site) : site;
  if (!site) return req.socket.destroy();
  const onward = request(
    { port: from.server.address().port, path: req.url, method: req.method, headers: req.headers },
    (answer) => {
      res.writeHead(answer.statusCode, answer.headers);
      answer.pipe(res);
    },
  );
  return req.pipe(onward);
});
for (const build of [A, B, C]) if (build) build.server = await pagesServer(build.root);
const origin = await listen(front);
const host = (next, itsWorker = null) => {
  site = next;
  worker = itsWorker;
  front.closeIdleConnections();
};

const browser = await launch();
const visitor = () =>
  browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'allow',
    reducedMotion: 'reduce',
  });

const open = async (context, path) => {
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(origin + BASE + path).catch((e) => page.errors.push(e.message.split('\n')[0]));
  return page;
};
const shown = (page) =>
  page.waitForSelector(SHOWN, { timeout: 20_000 }).then(
    () => true,
    () => false,
  );
/** Which build a page is of: every hashed file it has asked for is that build's. */
const buildOf = async (page) => {
  const asked = await page.evaluate(() => [
    ...performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname),
    ...[...document.scripts].filter((s) => s.src).map((s) => new URL(s.src).pathname),
  ]);
  const hashed = asked.filter((p) => /\/(assets|models)\//.test(p));
  const fits = [A, B, C].filter((b) => b && hashed.length && hashed.every((p) => b.files.has(p)));
  return fits.map((b) => b.name).join('') || 'a mix';
};
/** Waits until a worker of the wanted state has kept all the page has fetched. */
const settle = async (page, state = 'active') => {
  await page.waitForFunction(
    async (wanted) => (await navigator.serviceWorker.getRegistration())?.[wanted]?.state != null,
    state,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(2500);
};
const caches = (page) =>
  page.evaluate(async () => {
    const out = [];
    for (const name of await window.caches.keys())
      out.push([name, (await (await window.caches.open(name)).keys()).length]);
    return out;
  });
const shot = async (page, name) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) });
};
const visit = async (context, path, state) => {
  const page = await open(context, path);
  await shown(page);
  await settle(page, state);
  return page;
};
const check = async (context, path, build, words, { scene = true } = {}) => {
  const page = await open(context, path);
  const drawn = scene ? await shown(page) : true;
  await page.waitForTimeout(700);
  const said = await page.evaluate(() => document.body.innerText).catch(() => '');
  const of = await buildOf(page).catch(() => 'none');
  say(
    drawn && of.includes(build.name) && words.test(said) && !page.errors.length,
    `  /${path}: build ${of}, ${drawn ? 'drawn' : 'NOT drawn'}, "${said.replace(/\s+/g, ' ').slice(0, 70)}" ${page.errors.join('; ')}`,
  );
  return page;
};

{
  console.log('a. no connection');
  const context = await visitor();
  await (await visit(context, '')).close();
  await (await visit(context, 'choose?model=cup')).close();
  const crane = await visit(context, 'fold/crane');
  console.log('   kept:', JSON.stringify(await caches(crane)));
  const lacking = await crane.evaluate(async () => {
    const names = performance.getEntriesByType('resource').map((e) => e.name);
    const found = await Promise.all(names.map((n) => window.caches.match(n)));
    return names.filter((n, i) => /\/(assets|models)\//.test(n) && !found[i]);
  });
  say(lacking.length === 0, `  the crane's files are kept ${lacking.join(' ')}`);
  await crane.close();
  host(null);
  const garden = await check(context, '', A, /fold/i);
  const answers = await garden.evaluate(
    (files) =>
      Promise.all(
        files.map((file) =>
          fetch(file, { cache: 'reload' }).then(
            async (answer) => `${answer.status} ${(await answer.blob()).size}`,
            () => 'none',
          ),
        ),
      ),
    NAMED_FILES.map((file) => BASE + file),
  );
  const missing = NAMED_FILES.filter((_, i) => !/^200 [1-9]/.test(answers[i]));
  say(missing.length === 0, `  the icons and the manifest are kept ${missing.join(' ')}`);
  await garden.close();
  for (const step of [0, 12, 99]) {
    const page = await check(context, `fold/crane${step ? `?step=${step}` : ''}`, A, /crane/i);
    if (step === 12) await shot(page, 'offline-crane');
    await page.close();
  }
  const chooser = await check(context, 'choose?model=crane', A, /crane/i);
  await shot(chooser, 'offline-chooser');
  const holes = await chooser.evaluate(
    () => [...document.images].filter((i) => i.complete && !i.naturalWidth).length,
  );
  say(holes === 0, `  its menu has ${holes} missing pictures`);
  await chooser.close();
  await (await check(context, 'credits', A, /three/i, { scene: false })).close();
  await (await check(context, 'square', A, /square/i, { scene: false })).close();
  const unseen = await open(context, 'fold/whale');
  const notice = unseen.getByRole('button', { name: 'Try again' });
  const told = await notice.waitFor({ timeout: 20_000 }).then(
    () => true,
    () => false,
  );
  say(told, '  a model never opened: the page says so and offers "Try again"');
  await shot(unseen, 'offline-unseen');
  host(A);
  if (told) await notice.click();
  say(await shown(unseen), '  the connection back, "Try again" opens it');
  await context.close();
}
{
  console.log('b. a release');
  host(A);
  const context = await visitor();
  await (await visit(context, 'fold/crane')).close();
  host(B);
  const page = await visit(context, 'fold/crane', 'waiting');
  say((await buildOf(page)) === 'B', `  the first page after it is build ${await buildOf(page)}`);
  await page.close();
  await new Promise((r) => setTimeout(r, 1500));
  host(null);
  const after = await check(context, 'fold/crane?step=12', B, /crane/i);
  await after.waitForTimeout(1500);
  const left = await caches(after);
  say(left.length === 1, `  one build is kept: ${JSON.stringify(left)}`);
  await context.close();
}
{
  console.log('c. a release under an open tab');
  host(A);
  const context = await visitor();
  await (await visit(context, 'fold/crane')).close();
  const old = await visit(context, '');
  host(B);
  const fresh = await visit(context, 'fold/crane', 'waiting');
  say((await buildOf(fresh)) === 'B', `  a second tab is build ${await buildOf(fresh)}`);
  await old.evaluate((to) => {
    history.pushState(null, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `${BASE}fold/crane`);
  await old.waitForSelector('.tutorial', { timeout: 15_000 }).catch(() => {});
  say(
    (await shown(old)) && (await buildOf(old)) === 'A',
    `  the old tab opens the crane, build ${await buildOf(old)}`,
  );
  host(null);
  await old.reload();
  say(
    (await shown(old)) && (await buildOf(old)) === 'A',
    `  no connection, reloaded: build ${await buildOf(old)}`,
  );
  await fresh.reload();
  say(
    (await shown(fresh)) && (await buildOf(fresh)) === 'A',
    `  the second tab, reloaded: build ${await buildOf(fresh)}`,
  );
  await old.close();
  await fresh.close();
  await new Promise((r) => setTimeout(r, 1500));
  await (await check(context, 'fold/crane', B, /crane/i)).close();
  await context.close();
}
{
  console.log('d. a release half arrived');
  for (const [pages, itsWorker] of [
    [A, B],
    [B, A],
  ]) {
    host(A);
    const context = await visitor();
    await (await visit(context, 'fold/crane')).close();
    host(pages, itsWorker);
    const half = await open(context, 'fold/crane');
    await shown(half);
    await half.waitForTimeout(3000);
    const waiting = await half.evaluate(
      async () => !!(await navigator.serviceWorker.getRegistration()).waiting,
    );
    say(!waiting, `  pages of ${pages.name}, worker of ${itsWorker.name}: no new worker waits`);
    say((await buildOf(half)) === pages.name, `  online the page is build ${await buildOf(half)}`);
    await half.close();
    host(null);
    await (await check(context, 'fold/crane', A, /crane/i)).close();
    host(B);
    await (await visit(context, 'fold/crane', 'waiting')).close();
    await new Promise((r) => setTimeout(r, 1500));
    host(null);
    await (await check(context, 'fold/crane', B, /crane/i)).close();
    await context.close();
  }
}
if (C) {
  console.log('e. a release with no worker');
  say(!existsSync(join(C.root, BASE, 'sw.js')), '  it has none');
  host(A);
  const context = await visitor();
  await (await visit(context, 'fold/crane')).close();
  host(C);
  await (await check(context, 'fold/crane', C, /crane/i)).close();
  await (await check(context, '', C, /fold/i)).close();
  await context.close();
}
await browser.close();
for (const build of [A, B, C]) if (build) stop(build.server);
stop(front);
console.log(bad ? `${bad} BAD` : 'all ok');
process.exit(bad ? 1 : 0);
