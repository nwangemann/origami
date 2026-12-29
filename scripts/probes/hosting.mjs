// Does a build work where it is hosted? Proves a build on a server that answers as GitHub Pages does:
//   node scripts/probes/hosting.mjs <host folder> [base] [parts, e.g. a,b,e]
//     [--csp="<the build's line>"] [--stale=<host folder of a later build>] [--shots=<folder>]
//     [--walk=<file>] [--against=<file>]
// A build made for /origami/ lies in <host folder>/origami and is tried with the base /origami/.
// Exits 1 on a line that starts with BAD. A phone's screen, about three minutes. The parts:
//  a. every route opened directly and reloaded: status, words, step, scene, no request outside the
//     base, none twice, no missing file, nothing said in the console, no unused preload.
//  b. the first words' link with the entry script held back; then, with the app running, the way
//     from the garden to a model, Back and Forward. --walk writes the trail, --against compares it.
//  c. baked files are asked for once, by names that hold their bytes' hash.
//  d. (--stale) a release while the browser keeps the files of the one before. The two must differ
//     in the crane's motions.
//  e. a missing motions file, scene chunk or entry script: what is said, and that "Try again" mends it.
//  f. (--csp) the policy's hashes are those of the pages, which run under it without a violation.
//  g. the bytes of a first visit as sent (gzip). Printed, not judged.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { join } from 'node:path';
import { pagesServer } from '../pages-server.mjs';
import { SHOWN, buildFolder, launch, listen, readArgs, stop } from './lib.mjs';

const LINE =
  'hosting.mjs <host folder> [base] [parts] [--csp=] [--stale=] [--shots=] [--walk=] [--against=]';
const { rest: given, flag } = readArgs();
const B = given[1] ?? '/';
buildFolder(given[0] && join(given[0], B), LINE);
const folder = given[0];
const only = given[2];
const [CSP, STALE, SHOTS, WALK, AGAINST] = ['csp', 'stale', 'shots', 'walk', 'against'].map((n) =>
  flag(n),
);
if (STALE) buildFolder(join(STALE, B), LINE);
const run = (p) => !only || only.split(',').includes(p);
let bad = 0;
const say = (ok, line) => {
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${line}`);
};
let serving = folder; // the stale part swaps it
// a server whose folder can be swapped: ask a fresh pagesServer per folder, behind one port
const backs = new Map();
const back = async (f) => {
  if (!backs.has(f)) backs.set(f, await pagesServer(f, { base: B }));
  return backs.get(f);
};
await back(folder);
if (STALE) await back(STALE);
const front = createServer(async (q, r) => {
  const s = await back(serving);
  const p = request(
    {
      host: '127.0.0.1',
      port: s.address().port,
      path: q.url,
      method: q.method,
      headers: q.headers,
    },
    (a) => {
      r.writeHead(a.statusCode, a.headers);
      a.pipe(r);
    },
  );
  q.pipe(p);
});
const O = await listen(front);
const b = await launch();
const open = async (opts = {}) => {
  const c = await b.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
    ...opts,
  });
  const p = await c.newPage();
  const log = { said: [], req: [], docs: [] };
  p.on(
    'console',
    (m) =>
      ['error', 'warning'].includes(m.type()) &&
      !/THREE.Clock/.test(m.text()) &&
      log.said.push(`${m.type()}: ${m.text().slice(0, 160)}`),
  );
  p.on('pageerror', (e) => log.said.push('pageerror: ' + String(e).slice(0, 160)));
  p.on('response', (r) => {
    const u = r.url();
    if (!u.startsWith('http')) return;
    (r.request().isNavigationRequest() ? log.docs : log.req).push([
      u.replace(O, ''),
      r.status(),
      r.fromServiceWorker() ? 'sw' : '',
    ]);
  });
  p.on('request', (r) => {
    if (r.url().startsWith('http') && !r.url().startsWith(O + B))
      log.said.push('LEFT THE BASE: ' + r.url());
  });
  return [c, p, log];
};
// The name of a baked file in a build, checked against its bytes.
const built = (dir, f) => {
  const at = join(dir, B, 'models');
  const name = readdirSync(at).find((n) => n.replace(/-[0-9a-f]{8}\.json$/, '.json') === f);
  if (
    !name ||
    name === f ||
    name !==
      f.replace(
        /\.json$/,
        `-${createHash('sha256')
          .update(readFileSync(join(at, name)))
          .digest('hex')
          .slice(0, 8)}.json`,
      )
  )
    throw new Error(`${f}: ${name} is not named by its bytes`);
  return name;
};
const text = (p) =>
  p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim().slice(0, 110));
const settle = async (p, scene) => {
  if (scene) await p.waitForSelector(SHOWN, { timeout: 30000 }).catch(() => {});
  else await p.waitForTimeout(2500);
  await p.waitForTimeout(700);
};
const judge = (log) => {
  const count = {};
  for (const [u] of log.req) count[u] = (count[u] ?? 0) + 1;
  const twice = Object.keys(count).filter((u) => count[u] > 1);
  const lost = log.req.filter(([, s]) => s >= 400).map(([u, s]) => `${s} ${u}`);
  const said = [...new Set(log.said)].filter(
    (s) =>
      !/Failed to load resource: the server responded with a status of 404/.test(s) || lost.length,
  );
  return { twice, lost, said };
};
const ROUTES = [
  ['', true, /Fold a paper crane|Origami/i, null],
  ['fold/crane', true, /Step 1 of 23|Garden/, null],
  ['fold/cup', true, /Garden/, null],
  ['fold/crane?step=9', true, /Step 9 of 23/i, 9],
  ['fold/nope', false, /There is no model by that name/, null],
  ['nope', false, /There is no page at this address/, null],
];

if (run('a')) {
  console.log(`\n== a: routes under ${B}`);
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  for (const [path, scene, words, step] of ROUTES) {
    const [c, p, log] = await open();
    for (const visit of ['direct', 'reload']) {
      log.said.length = log.req.length = log.docs.length = 0;
      if (visit === 'direct') await p.goto(O + B + path, { waitUntil: 'commit' });
      else await p.reload({ waitUntil: 'commit' });
      await settle(p, scene);
      if (visit === 'direct') await p.waitForTimeout(5500); // Chromium warns of an unused preload some seconds after load
      const t = await text(p);
      const shown = await p.locator(SHOWN).count();
      const { twice, lost, said } = judge(log);
      const at = await p.evaluate(() => location.pathname + location.search);
      const status = log.docs.at(-1)?.[1];
      const wantStatus = /nope/.test(path) ? 404 : 200;
      const stepOk = step === null || new RegExp(`\\?step=${step}$`).test(at);
      say(
        status === wantStatus &&
          words.test(t) &&
          !!shown === scene &&
          !twice.length &&
          !lost.length &&
          !said.length &&
          stepOk &&
          at.startsWith(B),
        `${(B + path).padEnd(28)} ${visit.padEnd(6)} status ${status}, at ${at}, scene ${!!shown}, ${log.req.length} files, "${t.slice(0, 60)}"${twice.length ? ' TWICE ' + twice : ''}${lost.length ? ' LOST ' + lost : ''}${said.length ? ' SAID ' + said.join(' | ') : ''}`,
      );
      if (SHOTS && visit === 'direct')
        await p.screenshot({
          path: join(
            SHOTS,
            `${B.replaceAll('/', '_')}${path.replace(/\W+/g, '-') || 'landing'}.png`,
          ),
        });
    }
    await c.close();
  }
}

if (run('b')) {
  console.log(`\n== b: links, back and forward under ${B}`);
  {
    const [c, p, log] = await open();
    let go;
    const held = new Promise((d) => (go = d));
    await p.route(/assets\/index-[\w-]+\.js/, async (r) => {
      await held;
      await r.continue().catch(() => {});
    });
    await p.goto(O + B + 'fold/crane', { waitUntil: 'commit' });
    await p.waitForSelector('a.tutorial-link');
    await p.waitForTimeout(500);
    const href = await p.getAttribute('a.tutorial-link', 'href');
    const app = await p.evaluate(
      () =>
        !!document.querySelector('#root')?.hasChildNodes() &&
        !!document.getElementById('shell-failed'),
    );
    await p.click('a.tutorial-link');
    await p.waitForURL(O + B, { waitUntil: 'commit' });
    await p.waitForSelector('h1');
    const status = log.docs.at(-1)?.[1];
    const title = await p.evaluate(() => document.querySelector('h1')?.textContent);
    say(
      href === B && app && status === 200 && !!title,
      `first words, entry script held: "Garden" href ${href}, leads to ${new URL(p.url()).pathname} (status ${status}, a page load), title "${title}"`,
    );
    go();
    await c.close();
  }
  {
    const [c, p, log] = await open();
    await p.goto(O + B + 'fold/crane?step=3');
    await settle(p, true);
    const docs0 = log.docs.length;
    const href = await p.getAttribute('a.tutorial-link', 'href');
    await p.click('a.tutorial-link');
    await p.waitForFunction((x) => location.pathname === x, B);
    await settle(p, true);
    say(
      href === B && log.docs.length === docs0,
      `app running: "Garden" href ${href}, leads to ${new URL(p.url()).pathname} with no page load`,
    );
    // The trail leaves the base out, so two builds for different folders can be compared.
    const trail = [];
    const note = async (what) => {
      await p.waitForTimeout(3000);
      trail.push(
        `${what}: ${await p.evaluate((x) => (location.pathname.startsWith(x) ? '/' + location.pathname.slice(x.length) : 'OUTSIDE ' + location.pathname) + location.search, B)}, canvases ${await p.locator('canvas').count()}, scene ${await p.locator(SHOWN).count()}, focus ${await p.evaluate(() => document.activeElement?.className || document.activeElement?.nodeName)}`,
      );
    };
    await note('garden');
    await p.getByRole('button', { name: /begin/i }).click();
    await note('Begin');
    await p
      .getByRole('navigation', { name: 'Models' })
      .getByRole('button', { name: /^All \d+/ })
      .click();
    await p
      .getByRole('dialog', { name: 'All models' })
      .getByRole('button', { name: /^cup/i })
      .click();
    await note('Cup in sight');
    const way = p.getByRole('link', { name: 'Fold this' });
    const links = [await way.getAttribute('href')];
    await way.click();
    await p.waitForSelector('.tutorial-card', { timeout: 30000 }).catch(() => {});
    await note('Cup');
    await p.keyboard.press('ArrowRight');
    await note('next');
    for (const step of ['Back', 'Back', 'Forward', 'Forward', 'Back']) {
      await (step === 'Back' ? p.goBack() : p.goForward());
      await note(step);
    }
    await p.keyboard.press('Escape');
    await note('after Back, Esc');
    const { lost, said } = judge(log);
    if (WALK) writeFileSync(WALK, trail.join('\n'));
    const ref = AGAINST && existsSync(AGAINST) ? readFileSync(AGAINST, 'utf8') : null;
    console.log('    ' + trail.join('\n    '));
    say(
      links.every((l) => l === B + 'fold/cup') &&
        !trail.some((t) => /OUTSIDE/.test(t)) &&
        log.docs.length === docs0 &&
        !lost.length &&
        !said.length &&
        (ref === null || ref === trail.join('\n')),
      `the way in ${links}; page loads ${log.docs.length - docs0}; ${ref === null ? 'no trail to compare' : ref === trail.join('\n') ? 'the trail is that of the build before' : 'THE TRAIL DIFFERS'}${lost.length ? ' LOST ' + lost : ''}${said.length ? ' SAID ' + said.join(' | ') : ''}`,
    );
    await c.close();
  }
}

if (run('c')) {
  console.log(`\n== c: baked files by an address that changes with their content`);
  for (const [path, files] of [
    [
      '',
      [
        'crane.baked.json',
        'crane.bloom.baked.json',
        'crane.end.baked.json',
        'crane.frame.baked.json',
        'crane.open.baked.json',
      ],
    ],
    [
      'fold/crane',
      [
        'crane.baked.json',
        'crane.bloom.baked.json',
        'crane.frame.baked.json',
        'crane.open.baked.json',
      ],
    ],
    ['fold/cup', ['cup.bloom.baked.json', 'cup.frame.baked.json', 'cup.open.baked.json']],
  ]) {
    const [c, p, log] = await open();
    await p.goto(O + B + path);
    await settle(p, true);
    await p.waitForTimeout(2500);
    const asked = log.req.filter(([u]) => /models\//.test(u));
    const want = files.map((f) => `${B}models/${built(folder, f)}`).toSorted();
    say(
      JSON.stringify(asked.map(([u]) => u).toSorted()) === JSON.stringify(want) &&
        asked.every(([, s]) => s === 200),
      `${(B + path).padEnd(22)} ${asked.map(([u, s]) => `${s} ${u.replace(B + 'models/', '')}`).join(', ')}`,
    );
    await c.close();
  }
}

if (run('d') && STALE) {
  console.log(`\n== d: a release while the browser keeps yesterday's files (max-age=600)`);
  const [c, p, log] = await open();
  const cdp = await c.newCDPSession(p);
  await cdp.send('Network.enable');
  const net = [];
  cdp.on(
    'Network.responseReceived',
    (e) =>
      /crane\.baked/.test(e.response.url) &&
      net.push([
        e.response.url.replace(O, ''),
        e.response.fromDiskCache ? 'browser cache' : 'network',
      ]),
  );
  serving = folder;
  await p.goto(O + B);
  await settle(p, true);
  await p.waitForTimeout(2500);
  const old = log.req.find(([u]) => /crane\.baked-/.test(u))[0];
  serving = STALE;
  log.req.length = 0;
  log.said.length = 0;
  net.length = 0;
  const docNet = [];
  cdp.on(
    'Network.responseReceived',
    (e) =>
      e.type === 'Document' && docNet.push(e.response.fromDiskCache ? 'browser cache' : 'network'),
  );
  await p.goto('about:blank');
  await p.goto(O + B);
  await settle(p, true);
  const again = log.req.find(([u]) => /crane\.baked-/.test(u))?.[0] ?? net.at(-1)?.[0];
  const againFrom = net.at(-1)?.[1];
  const pageFrom = docNet.at(-1);
  const shown0 = await p.locator(SHOWN).count();
  net.length = 0;
  const kept = await p.evaluate(async (u) => {
    const r = await fetch(u);
    return (await r.text()).length;
  }, old);
  const keptFrom = net.at(-1)?.[1];
  log.req.length = 0;
  net.length = 0;
  await p.reload();
  await settle(p, true);
  await p.waitForTimeout(1500);
  const fresh = log.req.find(([u]) => /crane\.baked-/.test(u))?.[0];
  const freshFrom = net.at(-1)?.[1];
  const t = await text(p);
  const shown = await p.locator(SHOWN).count();
  const [sizeOld, sizeNew] = [folder, STALE].map(
    (f) => readFileSync(join(f, B, 'models', built(f, 'crane.baked.json'))).length,
  );
  console.log(
    `    first release, motions asked at: ${old}\n    after the release, the address opened again within ten minutes: the page from the ${pageFrom}, motions ${again} from the ${againFrom}, scene ${!!shown0}\n    the old address asked by hand: ${kept} bytes from the ${keptFrom} (old file ${sizeOld} bytes, new ${sizeNew})\n    the page loaded again: motions asked at ${fresh}, from the ${freshFrom}`,
  );
  say(
    fresh &&
      fresh !== old &&
      freshFrom === 'network' &&
      keptFrom === 'browser cache' &&
      kept === sizeOld &&
      shown === 1 &&
      shown0 === 1 &&
      !judge(log).said.length,
    `the new page asks a new address while the old one still answers from the cache, and shows its scene ("${t.slice(0, 40)}")`,
  );
  serving = folder;
  await c.close();
}

if (run('e')) {
  console.log(`\n== e: a missing file under ${B}`);
  for (const [name, re, words, path] of [
    ['motions answer 404', /crane\.baked-/, /This model could not be opened/, 'fold/crane?step=4'],
    ['a scene chunk answers 404', /assets\/Stage-/, /The garden did not load/, 'fold/crane?step=4'],
    [
      'the landing, a scene chunk answers 404',
      /assets\/LandingScene-/,
      /The garden did not load/,
      '',
    ],
    ['the entry script answers 404', /assets\/index-/, /The page did not load/, 'fold/crane'],
  ]) {
    const [c, p, log] = await open();
    let n = 0;
    await p.route(re, (r) => {
      n++;
      return r.continue({ url: O + B + 'assets/gone-in-a-release.js' });
    });
    await p.goto(O + B + path);
    await p
      .waitForFunction((w) => new RegExp(w).test(document.body.innerText), words.source, {
        timeout: 30000,
      })
      .catch(() => {});
    await p.waitForTimeout(1500);
    const t = await text(p);
    const gone = log.req.find(([u, s]) => /gone-in/.test(u) || s === 404);
    const again = p.getByText('Try again', { exact: true });
    const has = await again.count();
    await p.unroute(re);
    let mended = false;
    let at = '';
    if (has) {
      await again.first().click();
      await p.waitForSelector(SHOWN, { timeout: 30000 }).catch(() => {});
      mended = (await p.locator(SHOWN).count()) === 1;
      at = await p.evaluate(() => location.pathname + location.search);
    }
    say(
      words.test(t) && has && mended && at.startsWith(B + path.split('?')[0]),
      `${name.padEnd(40)} asked ${n}x, answer ${gone?.[1]}, reads "${t.slice(0, 70)}", Try again ${!!has}, then scene ${mended} at ${at}`,
    );
    await c.close();
  }
  {
    const r = await fetch(O + B + 'assets/gone-in-a-release.js');
    say(
      r.status === 404 && r.headers.get('cache-control') === 'max-age=600',
      `a chunk that no longer exists: status ${r.status}, ${r.headers.get('content-type')}, ${r.headers.get('cache-control')}`,
    );
  }
  {
    const r = await fetch(O + B.replace(/\/$/, '') + '?x=1', { redirect: 'manual' });
    if (B !== '/')
      say(
        r.status === 301 && r.headers.get('location') === B + '?x=1',
        `${B.replace(/\/$/, '')} without its slash: ${r.status} to ${r.headers.get('location')}`,
      );
  }
  {
    const r = await fetch(O + B + 'models/' + built(folder, 'crane.baked.json'), {
      headers: { 'accept-encoding': 'gzip' },
    });
    say(
      r.headers.get('content-encoding') === 'gzip' &&
        r.headers.get('cache-control') === 'max-age=600',
      `a baked file: ${r.status}, ${r.headers.get('content-encoding')}, ${r.headers.get('cache-control')}`,
    );
  }
}

if (run('f') && CSP) {
  console.log(`\n== f: the policy's hashes`);
  const line = CSP.replace(/^Content-Security-Policy: /, '');
  const policy = `default-src 'self'; ${line}`;
  for (const file of ['index.html', '404.html']) {
    const html = readFileSync(join(folder, B, file), 'utf8');
    const h = (tag) =>
      `'sha256-${createHash('sha256')
        .update(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(html)[1])
        .digest('base64')}'`;
    say(
      line.includes(h('style')) && line.includes(h('script')),
      `${file}: style ${h('style').slice(8, 20)}…, script ${h('script').slice(8, 20)}… are the build's line`,
    );
  }
  for (const path of ['', 'fold/crane?step=9', 'fold/cup', 'nope']) {
    const [c, p, log] = await open();
    await p.route(
      () => true,
      async (r) => {
        if (!r.request().isNavigationRequest()) return r.continue();
        const a = await r.fetch();
        return r.fulfill({
          response: a,
          headers: { ...a.headers(), 'content-security-policy': policy },
        });
      },
    );
    await p.goto(O + B + path);
    await settle(p, path !== 'nope');
    const shown = await p.locator(SHOWN).count();
    const { said } = judge(log);
    const styled = await p.evaluate(() =>
      getComputedStyle(document.body).fontFamily.includes('Shippori'),
    );
    say(
      (path === 'nope' || shown === 1) && !said.length && styled,
      `${(B + path).padEnd(26)} under the policy: scene ${!!shown}, styled ${styled}${said.length ? ' SAID ' + said.join(' | ') : ''}`,
    );
    await c.close();
  }
}

if (run('g')) {
  console.log(`\n== g: bytes as sent (gzip), a first visit`);
  for (const path of ['', 'fold/crane', 'fold/cup']) {
    const [c, p] = await open();
    const cdp = await c.newCDPSession(p);
    await cdp.send('Network.enable');
    let sum = 0;
    let n = 0;
    const by = {};
    const urls = {};
    cdp.on('Network.requestWillBeSent', (e) => {
      urls[e.requestId] = e.request.url;
    });
    cdp.on('Network.loadingFinished', (e) => {
      sum += e.encodedDataLength;
      n++;
      if (/open\.baked/.test(urls[e.requestId])) by.open = e.encodedDataLength;
    });
    await p.goto(O + B + path);
    await settle(p, true);
    await p.waitForTimeout(3000);
    console.log(
      `    ${(B + path).padEnd(22)} ${n} files, ${(sum / 1024).toFixed(0)} KB with headers; without the openness file ${((sum - (by.open ?? 0)) / 1024).toFixed(0)} KB`,
    );
    await c.close();
  }
}

await b.close();
stop(front);
for (const s of backs.values()) stop(s);
console.log(bad ? `\n${bad} BAD` : '\nall ok');
process.exitCode = bad ? 1 : 0;
