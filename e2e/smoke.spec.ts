// The site as a visitor meets it: built for the folder `/origami/` and served as a static host
// serves it (playwright.config.ts). Promises: it opens there, a phone's tap opens a model, the way
// from the garden to the first fold and back is one visit of the scene, the chooser changes its
// model and keeps each one's name and way in within the window, every model folds to the finish, a
// link to a step leaves the saved place alone, a clicker's keys step through a fold while the
// screen stays awake, a tier measured on an earlier visit is used again, it says something useful when the scene cannot load, reduced motion is kept
// to, a browser without WebGL still has the words, and a finished model folds again however its
// files come. The tests go by roles, addresses and states, never by a sentence or a pixel.
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  CREASE_WORDS,
  LANDING,
  PAPER_NOW,
  PRINT_WORDS,
  TIER_PROBE,
  WATCH_WORDS,
} from '../src/design/pages.ts';
import stepCounts from '../src/models/steps.json' with { type: 'json' };
import { menuModels } from '../scripts/menu-order.ts';

/** The folder the tested site lives in, and that every address it asks for must lie under. */
const BASE = '/origami/';

/** Every model of the menu, in its order, by the address of its fold. */
const models = (await menuModels()).map(({ id, title }) => ({
  title,
  address: `${BASE}fold/${id}`,
}));
const addresses = models.map(({ address }) => address);

/** Where the device keeps a measured tier (`TIER_KEY` in src/state/tier.ts, which needs a browser). */
const TIER_KEY = 'origami:v1:tier';

/** The model the chooser opens on until another has been in sight. */
const OPENS_ON = `${BASE}fold/${LANDING.firstModelId}`;

/** Collects what went wrong on a page: thrown errors, logged errors, requests outside the folder. */
function watch(page: Page): string[] {
  const faults: string[] = [];
  page.on('pageerror', (error) => faults.push(`page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') faults.push(`console error: ${message.text()}`);
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && !url.pathname.startsWith(BASE)) {
      faults.push(`asked outside ${BASE}: ${request.url()}`);
    }
  });
  return faults;
}

/** The step the address names (none at the bare sheet). */
const stepOf = (page: Page): number => Number(new URL(page.url()).searchParams.get('step') ?? 0);

const nextStep = (page: Page) => page.getByRole('button', { name: 'Next step' });
/** Shown on the last step, and enabled once its fold has played. */
const finish = (page: Page) => page.getByRole('button', { name: 'Finish' });
const finished = (page: Page) => page.getByRole('group', { name: 'Finished' });

/**
 * How long a scene may take to show, or a model to play through to its finished state. Drawn in
 * software on a busy machine both take many times longer than on a GPU, and the tests are not
 * about the time.
 */
const UNHURRIED = { timeout: process.env.CI ? 180_000 : 60_000 };

/** How long the address may take to follow a press of Next before the press is made again. */
const FOLLOWS_MS = process.env.CI ? 90_000 : 15_000;

/** The scene is drawn: its canvas is in the page and no longer held back while it warms up. */
async function sceneShows(page: Page): Promise<void> {
  const stage = page.locator('.stage-canvas');
  await expect(stage.locator('canvas')).toBeVisible(UNHURRIED);
  await expect(stage).not.toHaveClass(/is-warming/, UNHURRIED);
}

/** The chooser's menu: every model in a list beside the paper, or a strip with a sheet of them all. */
const menu = (page: Page) => page.getByRole('navigation', { name: 'Models' });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'All models' });
/** The buttons that each name a model, in the list or in the open sheet: name, level, minutes, steps. */
const names = (within: Locator) => within.getByRole('button', { name: /, \d+ steps/ });
/** A model's own button there: its name comes first. */
const nameOf = (within: Locator, title: string) =>
  within.getByRole('button', { name: new RegExp(`^${title},`, 'i') });

/**
 * Opens the strip's sheet with one press. One made while the chooser is still arriving counts, once
 * its words are in sight.
 */
async function openSheet(page: Page, touch = false): Promise<void> {
  const all = menu(page).getByRole('button', { name: /^All \d+/ });
  await expect(menu(page)).toHaveCSS('opacity', '1', UNHURRIED);
  if (touch) await all.tap();
  else await all.click();
  await expect(sheet(page)).toBeVisible(UNHURRIED);
}

/** Picks a model in the strip's sheet, which closes on it. */
async function pick(page: Page, title: string, touch = false): Promise<void> {
  await openSheet(page, touch);
  const card = nameOf(sheet(page), title);
  if (touch) await card.tap();
  else await card.click();
  await expect(sheet(page)).toBeHidden();
}

/**
 * Takes the chooser's way into the fold of the model at `address`, once that model is the one in
 * sight. A press while the chooser is still arriving only hurries the arrival, so it is pressed
 * until the model's page opens.
 */
async function foldThis(page: Page, address: string, touch = false): Promise<void> {
  const way = page.getByRole('link', { name: 'Fold this' });
  await expect(way).toHaveAttribute('href', address, UNHURRIED);
  await expect(async () => {
    if (new URL(page.url()).pathname !== address) {
      if (touch) await way.tap({ timeout: 2000 });
      else await way.click({ timeout: 2000 });
    }
    expect(new URL(page.url()).pathname).toBe(address);
  }).toPass(UNHURRIED);
}

/**
 * The paper lies. A press on the way is kept and pressed again as the passage ends, so a test that
 * pressed once more beside it would take two steps: it waits, as its page is up, and then presses.
 */
async function paperLies(page: Page): Promise<void> {
  await expect(page.locator('html')).not.toHaveClass(/is-passing/, UNHURRIED);
}

test('the site opens in its folder', async ({ page }) => {
  const faults = watch(page);
  const response = await page.goto('./?tier=low');
  expect(response?.status()).toBe(200);

  // A machine that cannot draw fails here, with the reason, and not later in a timeout.
  const renderer = await page.evaluate(`(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  })()`);
  console.log(`WebGL 2 renderer: ${String(renderer)}`);
  expect(renderer, 'this browser can make a WebGL 2 context').not.toBeNull();

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // The one place where the scene chooses its own quality from its first frames.
  await sceneShows(page);

  // Begin leads to the chooser, which names every model and offers the way into one of them.
  await page.getByRole('button', { name: 'Begin' }).click();
  await expect(page).toHaveURL((url) => url.pathname === `${BASE}choose`);
  await openSheet(page);
  await expect(names(sheet(page))).toHaveCount(addresses.length);
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  const way = await page.getByRole('link', { name: 'Fold this' }).getAttribute('href', UNHURRIED);
  expect(addresses).toContain(way);
  expect(faults).toEqual([]);
});

// The models in groups, a test each, so that a longer list takes more tests and not more time in one.
// The groups are small: each test then takes about as long as one that folds a model, and the parts
// the tests run in on CI come out alike.
const PHONE_GROUP = 2;
for (let first = 0; first < addresses.length; first += PHONE_GROUP) {
  const group = models.slice(first, first + PHONE_GROUP);
  const which = `${first + 1} to ${first + group.length}`;
  test(`on an upright phone a tap on each model and on the way in opens its model, ${which}`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    const faults = watch(page);
    for (const { title, address } of group) {
      await page.goto('./?tier=low');
      await page.getByRole('button', { name: 'Begin' }).tap();
      await pick(page, title, true);
      await foldThis(page, address, true);
    }
    expect(faults).toEqual([]);
    await context.close();
  });
}

test('from the chooser to the first fold and back to the garden, the scene never leaves sight', async ({
  page,
}) => {
  const faults = watch(page);
  await page.goto('./?tier=low');
  await sceneShows(page);
  // A first visit begins with the model the chooser opens on.
  await page.getByRole('button', { name: 'Begin' }).click();
  await expect(page).toHaveURL((url) => url.pathname === `${BASE}choose`);
  await expect(page.getByRole('link', { name: 'Fold this' })).toHaveAttribute('href', OPENS_ON);
  // The way in has focus, on a page come to from another.
  await expect(page.getByRole('link', { name: 'Fold this' })).toBeFocused();
  // The garden's own model, whose paper every page on the way shows.
  const crane = `${BASE}fold/crane`;
  await pick(page, 'Crane');
  await expect(page.getByRole('application')).toHaveClass(/is-shown/, UNHURRIED);
  await sceneShows(page);
  // All the way into the fold needs has come: the model's page, its scene and its paper.
  await page.waitForLoadState('networkidle');
  await page.evaluate(`(() => {
    const stage = document.querySelector('.stage-canvas');
    window.__held = 0;
    new MutationObserver(() => {
      if (stage.classList.contains('is-warming')) window.__held += 1;
    }).observe(stage, { attributes: true, attributeFilter: ['class'] });
  })()`);
  await foldThis(page, crane);
  await expect(nextStep(page)).toBeVisible();
  await expect(nextStep(page)).toBeFocused();
  // The paper has come to rest on its page: Back from here is a way of its own, not a turn.
  await page.waitForTimeout(2500);
  // Back leads to the chooser, on the same model, in a passage: the page takes the scene over
  // as it stands, where a page that asked for the scene afresh would blank it and fade it in.
  await page.goBack();
  await expect(page.locator('.chooser')).toHaveAttribute('data-passage', '');
  await expect(page.locator('.chooser-stage')).toHaveClass(/is-handed/);
  await expect(page.getByRole('link', { name: 'Fold this' })).toHaveAttribute('href', crane);
  // And Back again to the garden, the same way.
  await page.waitForTimeout(2500);
  await page.goBack();
  await expect(page.locator('.landing')).toHaveAttribute('data-passage', '');
  // Begin now opens the model last in sight, the crane on the stone: the same picture again.
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'Begin' }).click();
  await expect(page.locator('.chooser')).toHaveAttribute('data-passage', '');
  await expect(page.getByRole('link', { name: 'Fold this' })).toHaveAttribute('href', crane);
  // One visit of the scene for the whole way: it was never held back to warm up again.
  expect(await page.evaluate('window.__held')).toBe(0);
  expect(faults).toEqual([]);
});

test('a page left before its scene came up leaves the next page its scene', async ({ page }) => {
  // The paper's code and the chooser's scene wait until they are let through.
  const held = (chunk: RegExp): Promise<() => void> =>
    new Promise((ready) => {
      const letGo = new Promise<void>((go) => ready(go));
      void page.route(chunk, async (route) => {
        await letGo;
        await route.continue();
      });
    });
  const paper = await held(/\/PaperMesh-/);
  const chooser = await held(/\/ChooserScene-/);
  await page.goto('./?tier=low');
  // The canvas is in the garden's page, and nothing can be drawn on it yet.
  await expect(page.locator('.stage-canvas canvas')).toBeAttached(UNHURRIED);
  await page.getByRole('button', { name: 'Begin' }).click();
  await expect(page).toHaveURL((url) => url.pathname === `${BASE}choose`);
  // It comes up while the next page's scene is still on its way, and draws nothing yet.
  paper();
  await expect(menu(page)).toBeVisible();
  await page.waitForTimeout(1500);
  chooser();
  await expect(page.getByRole('application')).toHaveClass(/is-shown/, UNHURRIED);
  await sceneShows(page);
});

// Every model folds to the finish, a test each, so that they run side by side.
test('the last model folds to the finish, from the chooser, one step at a time', async ({
  page,
}) => {
  test.slow();
  const faults = watch(page);
  await page.goto('./?tier=low');
  await page.getByRole('button', { name: 'Begin' }).click();
  await pick(page, models.at(-1)!.title);
  await foldThis(page, addresses.at(-1)!);
  await expect(nextStep(page)).toBeEnabled();
  await paperLies(page);
  await sceneShows(page);
  let step = stepOf(page);
  while (await nextStep(page).isVisible()) {
    step += 1;
    // The paper lies, so each press counts once; the retry is for a press that
    // came before the page could take it. The address follows the step a moment
    // later, and much later where the scene is drawn in software: it gets time
    // before another press, or one step would be pressed twice.
    await expect(async () => {
      if (stepOf(page) < step) await nextStep(page).click({ timeout: 2000 });
      await expect
        .poll(() => stepOf(page), { message: `step ${step}`, timeout: FOLLOWS_MS })
        .toBe(step);
    }).toPass(UNHURRIED);
  }
  expect(step).toBeGreaterThan(1);
  // The last step keeps its words until Finish is pressed, also over a reload.
  await expect(finish(page)).toBeEnabled(UNHURRIED);
  await page.reload();
  await expect(finish(page)).toBeEnabled(UNHURRIED);
  await expect(finished(page)).toBeHidden();
  await sceneShows(page);
  await finish(page).click();
  await expect(finished(page)).toBeVisible(UNHURRIED);
  expect(faults).toEqual([]);
});

/** A step short of the last in every model, the shortest of three steps included. */
const PART_WAY = 2;

for (const [row, address] of addresses.slice(0, -1).entries()) {
  test(`${address} folds to the finish, by its address, part way in`, async ({ page }) => {
    test.slow();
    const faults = watch(page);
    const response = await page.goto(`${address}?step=${PART_WAY}&tier=low`);
    expect(response?.status()).toBe(200);
    await expect(nextStep(page)).toBeEnabled();
    expect(stepOf(page)).toBe(PART_WAY);
    await sceneShows(page);
    await page.keyboard.press('End');
    await finish(page).click(UNHURRIED);
    await expect(finished(page)).toBeVisible(UNHURRIED);
    expect(stepOf(page)).toBeGreaterThan(PART_WAY);

    if (row === 0) {
      await test.step('the address holds the step: loaded again, the model is still finished', async () => {
        const last = stepOf(page);
        await page.reload();
        await expect(finished(page)).toBeVisible(UNHURRIED);
        expect(stepOf(page)).toBe(last);
        await sceneShows(page);
      });
    }
    expect(faults).toEqual([]);
  });
}

test('a link to a step keeps its address and leaves the saved place alone', async ({ page }) => {
  const faults = watch(page);
  const crane = `${BASE}fold/crane`;
  const step = async (n: number): Promise<void> => {
    await sceneShows(page);
    await nextStep(page).click();
    await expect.poll(() => stepOf(page)).toBe(n);
  };
  const keptPlace = async (n: number): Promise<void> => {
    await page.goto('./choose?model=crane&tier=low');
    const way = page.getByRole('link', { name: 'Carry on' });
    await expect(way).toHaveAttribute('href', `${crane}?step=${n}`, UNHURRIED);
  };
  // A place of the visitor's own: nothing was saved before it, so the first move saves.
  await page.goto(`${crane}?step=11&tier=low`);
  await step(12);

  // Someone's link to an earlier step, followed a move, loaded again, and followed one more.
  await page.goto(`${crane}?tier=low&step=5&from=a%20friend#x`);
  await step(6);
  await page.reload();
  await step(7);
  expect(new URL(page.url()).search).toBe('?tier=low&step=7&from=a%20friend');
  expect(new URL(page.url()).hash).toBe('#x');
  await keptPlace(12);

  // A link to a later step, looked at for one move.
  await page.goto(`${crane}?step=15&tier=low`);
  await step(16);
  await keptPlace(12);
  expect(faults.filter((fault) => !fault.includes('status of 404'))).toEqual([]);
});

test("a clicker's keys move the steps, and the screen is kept awake while a model is open", async ({
  page,
}) => {
  const faults = watch(page);
  // Counts the locks held, and can hide the page: the browser's own state cannot be read here.
  await page.addInitScript(`(() => {
    window.__locks = 0;
    let shown = 'visible';
    const held = new Set();
    Object.defineProperty(document, 'visibilityState', { get: () => shown });
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => {
      const lock = { released: false, release: async () => {
        if (!lock.released) { lock.released = true; held.delete(lock); window.__locks -= 1; }
      } };
      held.add(lock);
      window.__locks += 1;
      return lock;
    } } });
    window.__show = (yes) => {
      shown = yes ? 'visible' : 'hidden';
      if (!yes) for (const lock of [...held]) lock.release();
      document.dispatchEvent(new Event('visibilitychange'));
    };
  })()`);
  const locks = () => page.evaluate('window.__locks');
  await page.goto('./fold/cup?step=3&tier=low');
  await sceneShows(page);
  await expect.poll(locks).toBe(1);

  const press = async (key: string, step: number): Promise<void> => {
    await page.keyboard.press(key);
    await expect.poll(() => stepOf(page), key).toBe(step);
  };
  await press('PageDown', 4);
  await press('PageUp', 3);
  // The same on the steps line, whose arrows stay its own.
  await page.getByRole('slider').focus();
  await press('PageDown', 4);
  await press('PageUp', 3);
  await press('ArrowRight', 4);

  // Hidden, the page has no lock; shown again, it takes one. However many moves, it holds one.
  await page.evaluate('window.__show(false)');
  expect(await locks()).toBe(0);
  await page.evaluate('window.__show(true)');
  await expect.poll(locks).toBe(1);

  // On the last step Page Down is Finish, also from the steps line; Esc leaves, and the lock goes.
  await press('End', 7);
  await expect(finish(page)).toBeEnabled(UNHURRIED);
  await expect(async () => {
    await page.keyboard.press('PageDown');
    await expect(finished(page)).toBeVisible({ timeout: 2000 });
  }).toPass(UNHURRIED);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL((url) => url.pathname === `${BASE}choose`);
  await expect.poll(locks).toBe(0);
  expect(faults.filter((fault) => !fault.includes('status of 404'))).toEqual([]);
});

test('the chooser puts another model on the stone', async ({ page }) => {
  // A computer's window: the menu is the list.
  await page.setViewportSize({ width: 1024, height: 768 });
  const faults = watch(page);
  await page.goto('./choose?tier=low');
  await sceneShows(page);
  await expect(names(menu(page))).toHaveCount(addresses.length);
  const stage = page.getByRole('application');
  await expect(stage).toHaveClass(/is-shown/, UNHURRIED);
  const first = await stage.getAttribute('aria-label');

  // Another model's paper is made while the first is still drawn; then the label follows it.
  const other = nameOf(menu(page), models.find(({ address }) => address !== OPENS_ON)!.title);
  await other.click();
  await expect(other).toHaveAttribute('aria-current', 'true');
  await expect(stage).not.toHaveAttribute('aria-label', first ?? '', UNHURRIED);
  // The address has no file in the build: the host answers it with the site's 404 page, which opens it.
  expect(faults.filter((fault) => !fault.includes('status of 404'))).toEqual([]);
});

test('a paper color chosen is kept for every model, and leaves the printed paper as it is', async ({
  page,
}) => {
  const faults = watch(page);
  await page.goto('./choose?model=crane&tier=low');
  await sceneShows(page);
  const colors = page.getByRole('radiogroup', { name: 'Color' });
  const papers = page.getByRole('radiogroup', { name: 'Paper' });
  // The crane's own indigo is one of the papers: it is the one marked before any is chosen.
  await expect(colors.getByRole('radio', { name: 'Indigo' })).toBeChecked();
  await colors.getByRole('radio', { name: 'Red' }).check({ force: true });
  expect(await page.evaluate(`localStorage.getItem('origami:v1:paper-color')`)).toBe('beni');

  // Kept on the device, and for a model other than the one it was chosen on.
  await page.goto('./choose?model=paper-dart&tier=low');
  await sceneShows(page);
  await expect(colors.getByRole('radio', { name: 'Red' })).toBeChecked();
  // The paper dart's own blue is none of the papers offered: it stands first in the row, to come back to.
  await expect(colors.getByRole('radio', { name: "This model's color" })).not.toBeChecked();

  // The print and the color are two choices: neither changes the other.
  await page.goto('./choose?model=crane&tier=low');
  await sceneShows(page);
  await papers.getByRole('radio', { name: 'Waves' }).check({ force: true });
  await expect(colors.getByRole('radio', { name: 'Red' })).toBeChecked();
  await colors.getByRole('radio', { name: 'Green' }).check({ force: true });
  await expect(papers.getByRole('radio', { name: 'Waves' })).toBeChecked();
  expect(faults.filter((fault) => !fault.includes('status of 404'))).toEqual([]);
});

// Each window with the models in groups, a test each, so that none is long where drawing is slow.
const MENU_GROUP = 13;
for (const [width, height, touch] of [
  [1280, 800, false],
  [390, 844, true],
] as const) {
  for (let first = 0; first < models.length; first += MENU_GROUP) {
    const group = models.slice(first, first + MENU_GROUP);
    const which = `${width} wide, ${first + 1} to ${first + group.length}`;
    test(`with every model in the menu, each can be chosen and its name and way in are in the window, ${which}`, async ({
      browser,
    }) => {
      test.slow();
      const context = await browser.newContext({
        viewport: { width, height },
        hasTouch: touch,
        isMobile: touch,
      });
      const page = await context.newPage();
      await page.goto('./choose?tier=low');
      for (const { title, address } of group) {
        if (touch) await pick(page, title, true);
        else await nameOf(menu(page), title).click();
        // Whole and in the window as the page stands: nothing here may scroll them into it.
        const way = page.getByRole('link', { name: 'Fold this' });
        await expect(way).toHaveAttribute('href', address);
        await expect(way, `the way into ${title} at ${width}`).toBeInViewport({ ratio: 1 });
        const heading = page.getByRole('heading', { level: 1 });
        await expect(heading).toHaveText(new RegExp(`^${title}$`, 'i'));
        await expect(heading, `the name ${title} at ${width}`).toBeInViewport({ ratio: 1 });
      }
      await context.close();
    });
  }
}

test('a step shows the finished model and comes back, and the chooser tells about a model', async ({
  page,
}) => {
  const faults = watch(page);
  await page.goto('./fold/crane?step=5&tier=low');
  await sceneShows(page);
  await page.getByRole('button', { name: 'See it finished' }).click();
  await page.getByRole('button', { name: 'Back to the step' }).click();
  await expect(page.getByRole('button', { name: 'See it finished' })).toBeVisible();
  expect(stepOf(page)).toBe(5);

  await page.goto('./choose?model=crane&tier=low');
  await sceneShows(page);
  await page.getByRole('button', { name: 'About this model' }).click();
  const about = page.locator('dialog.about-sheet');
  await expect(about).toBeVisible();
  await expect(about).toContainText(/crane/i);
  await page.keyboard.press('Escape');
  await expect(about).toBeHidden();
  expect(faults.filter((fault) => !fault.includes('status of 404'))).toEqual([]);
});

test('a finished model names the next one, which opens where the paper in the hand already is', async ({
  page,
}) => {
  const faults = watch(page);
  // The kite's last step, opened by its address, shows the kite finished.
  await page.goto('./fold/kite?step=3&tier=low');
  await sceneShows(page);
  await expect(finished(page)).toBeVisible(UNHURRIED);
  await page.locator('.tutorial-next').getByRole('link', { name: 'Sailboat' }).click();
  // The finished kite is the sailboat after its third step.
  await expect(page).toHaveURL(/\/fold\/sailboat\?step=3$/, UNHURRIED);
  await expect(page.getByText('Step 3 of 5')).toBeVisible(UNHURRIED);
  // The crane ends its path: its card names no next model.
  await page.goto('./fold/crane?step=23&tier=low');
  await expect(finished(page)).toBeVisible(UNHURRIED);
  await expect(page.locator('.tutorial-next')).toHaveCount(0);
  expect(faults.filter((fault) => !fault.includes('status of 404'))).toEqual([]);
});

test('a tier measured within the week is used again, and an older one is not', async ({ page }) => {
  const faults = watch(page);
  /** What the page says of its tier: the detail of its own `o:tier` mark. */
  const chosen = () =>
    page.evaluate(
      () =>
        (performance.getEntriesByName('o:tier')[0] as PerformanceMark | undefined)?.detail as
          { tier: string; remembered: boolean } | undefined,
    );
  const keep = (at: number) =>
    page.evaluate(([key, value]) => localStorage.setItem(key, value), [
      TIER_KEY,
      JSON.stringify({ tier: 'low', at }),
    ] as const);

  // A forced tier is not kept, so this visit only gives the page its storage.
  await page.goto('./?tier=low');
  await keep(Date.now());
  await page.goto('./');
  await sceneShows(page);
  expect(await chosen()).toEqual(expect.objectContaining({ tier: 'low', remembered: true }));

  await keep(Date.now() - (TIER_PROBE.keepDays + 1) * 86_400_000);
  await page.goto('./');
  await sceneShows(page);
  expect(await chosen()).toEqual(expect.objectContaining({ remembered: false }));
  expect(faults).toEqual([]);
});

test('the site says what is wrong and offers a way on', async ({ page }) => {
  await test.step('the scene cannot be had: the card stays, a line offers to load again', async () => {
    let refused = 0;
    await page.route(/\/assets\/TutorialScene-[^/]+\.js$/, (route) => {
      refused += 1;
      return route.abort();
    });
    await page.goto('./fold/cup?tier=low');
    await expect(nextStep(page)).toBeEnabled();
    const notice = page.getByRole('status').filter({ has: page.getByRole('button') });
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(/\w+/);
    expect(refused, 'the scene was asked for, and asked for again').toBeGreaterThanOrEqual(2);
    await page.unroute(/\/assets\/TutorialScene-[^/]+\.js$/);
  });

  await test.step('an address with no page: the host answers 404, the page says so', async () => {
    const faults = watch(page);
    const response = await page.goto('./fold/no-such-model');
    expect(response?.status()).toBe(404);
    const main = page.getByRole('main');
    await expect(main).toContainText(/\w+/);
    await expect(main.getByRole('link')).toHaveAttribute('href', BASE);
    // The browser itself logs the document's status.
    expect(faults.filter((fault) => !/404/.test(fault))).toEqual([]);
  });
});

test('with reduced motion the crane already rests, no page flies, and a model still folds', async ({
  browser,
}) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  const faults = watch(page);
  // Counts the passages, in which the camera flies from page to page.
  await page.addInitScript(`(() => {
    window.__passages = 0;
    new MutationObserver(() => {
      if (document.documentElement.classList.contains('is-passing')) window.__passages += 1;
    }).observe(document, { attributes: true, attributeFilter: ['class'], subtree: true });
  })()`);

  // A first visit: the scale under the name is on the crane's last step from the start, where it
  // would count the steps up as the crane folds, and there is nothing to skip or to watch again.
  await page.goto('./?tier=low');
  await sceneShows(page);
  await expect(page.locator('.landing-stage')).toHaveClass(/is-shown/, UNHURRIED);
  await expect(page.locator('.landing-ticks i').last()).toHaveClass('is-now');
  await expect(page.locator('.landing-beside')).toHaveCount(0);

  // The garden's crane is on the stone all the way, where a passage would carry it.
  const crane = `${BASE}fold/crane`;
  await page.getByRole('button', { name: 'Begin' }).click();
  await pick(page, 'Crane');
  await sceneShows(page);
  await page.waitForLoadState('networkidle');
  await foldThis(page, crane);
  await sceneShows(page);
  for (const step of [1, 2]) {
    await nextStep(page).click();
    await expect.poll(() => stepOf(page)).toBe(step);
  }
  // The knob follows the paper: it has folded.
  await expect(page.getByRole('slider')).toHaveValue('2', UNHURRIED);
  await page.keyboard.press('End');
  await finish(page).click(UNHURRIED);
  await expect(finished(page)).toBeVisible(UNHURRIED);
  expect(await page.evaluate('window.__passages')).toBe(0);
  expect(faults).toEqual([]);
  await context.close();
});

test('without WebGL every page keeps its words and controls, and says why nothing is drawn', async ({
  page,
}) => {
  await page.addInitScript(`(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      return /webgl/.test(kind) ? null : real.call(this, kind, ...rest);
    };
  })()`);
  const thrown: string[] = [];
  page.on('pageerror', (error) => thrown.push(error.message));
  // A line, and no button to load again: that would not help.
  const says = async (): Promise<void> => {
    const notice = page.locator('.notice');
    await expect(notice).toBeVisible(UNHURRIED);
    await expect(notice).toHaveRole('status');
    await expect(notice).toContainText(/\w+/);
    await expect(notice.getByRole('button')).toHaveCount(0);
  };

  await page.goto('./');
  await says();
  await page.getByRole('button', { name: 'Begin' }).click();
  await expect(menu(page)).toBeVisible();
  await says();
  await foldThis(page, OPENS_ON);
  await says();
  // The steps can still be read, one by one.
  for (const step of [1, 2]) {
    await nextStep(page).click();
    await expect.poll(() => stepOf(page)).toBe(step);
  }
  expect(thrown).toEqual([]);
});

test('a finished model folds again however its files come', async ({ page }) => {
  // The paper's shade never comes, and its motions fail while the line is down.
  let down = true;
  await page.route(/\/crane\.open\.baked-/, () => {});
  await page.route(/\/crane\.baked-/, (route) => (down ? route.abort() : route.continue()));
  const last = await test.step('the line is down: a move ends in a way on', async () => {
    await page.goto('./fold/crane?step=23&tier=low');
    await sceneShows(page);
    await page.keyboard.press('ArrowLeft');
    await expect(finish(page)).toBeVisible();
    const step = stepOf(page);
    await page.keyboard.press('ArrowLeft');
    // The page says so in the place of the card.
    await expect(page.getByRole('slider')).toBeHidden();
    return step;
  });

  await test.step('the line is back: the same page folds, without a reload', async () => {
    down = false;
    await page.getByRole('main').getByRole('link').click();
    await page.getByRole('button', { name: 'Begin' }).click();
    // The chooser opens on the model that was left, with the way back into it.
    await page.getByRole('link', { name: 'Carry on', exact: true }).click();
    await sceneShows(page);
    // The knob follows the paper, not the step asked for.
    await expect(page.getByRole('slider')).toHaveValue(String(last - 1), UNHURRIED);
    // A key while the paper is still opening only hurries it: the next one counts.
    await expect(async () => {
      if ((await page.getByRole('slider').inputValue()) === String(last - 1)) {
        await page.keyboard.press('ArrowLeft');
      }
      await expect(page.getByRole('slider')).toHaveValue(String(last - 2), { timeout: 3000 });
    }).toPass(UNHURRIED);
  });
});

test('a model has a sheet to print: every step drawn, reached from the chooser, with a way back', async ({
  page,
}) => {
  const faults = watch(page);
  await page.goto('./choose?model=cup&tier=low');
  await page.getByRole('link', { name: PRINT_WORDS.wayInFull }).click();
  await expect(page).toHaveURL(/\/fold\/cup\?print$/);
  // A drawing for each step, and the finished model last; no scene is asked for.
  const steps = page.getByRole('main').locator('ol > li');
  await expect(steps).toHaveCount(stepCounts.cup + 1);
  await expect(steps.locator('svg')).toHaveCount(stepCounts.cup);
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(page.getByRole('button', { name: PRINT_WORDS.print })).toBeEnabled();
  // A model with harder folds has its sheet too.
  await page.goto('./fold/crane?print');
  await expect(steps.locator('svg')).toHaveCount(stepCounts.crane);
  await page.getByRole('link', { name: PRINT_WORDS.back }).click();
  await expect(page).toHaveURL(/\/fold\/crane$/);
  await sceneShows(page);
  await page.goto('./choose?model=crane&tier=low');
  await expect(page.getByRole('button', { name: 'About this model' })).toBeVisible();
  await expect(page.getByRole('link', { name: PRINT_WORDS.wayInFull })).toBeVisible();
  expect(faults).toEqual([]);
});

test('a model has its crease pattern with a FOLD file, a drawing to check a step by, and folds by itself', async ({
  page,
}) => {
  // Watching the cup to its end takes most of a minute.
  test.slow();
  const faults = watch(page);
  // The crease pattern: one drawing, no scene, and a file other origami software reads.
  await page.goto('./fold/cup?creases');
  await expect(page.getByRole('main').locator('svg').first()).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: CREASE_WORDS.download }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('cup.fold');
  const fold = JSON.parse(
    await (await file.createReadStream()).toArray().then((c) => Buffer.concat(c).toString()),
  );
  expect(fold.file_spec).toBe(1.2);
  expect(fold.edges_assignment).toHaveLength(fold.edges_vertices.length);
  expect(fold.file_frames).toHaveLength(stepCounts.cup);
  // "Check your paper": the paper as the step leaves it, in a sheet over the page.
  await page.goto('./fold/cup?step=2&tier=low');
  await sceneShows(page);
  // The helpers keep their place while Help is closed, out of reach until it opens.
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await page.getByRole('button', { name: PAPER_NOW.way }).click();
  const drawing = page.getByRole('dialog', { name: PAPER_NOW.title(2) });
  await expect(drawing.locator('svg')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawing).toBeHidden();
  // Watching: the model folds from the bare sheet to its finish with one control and no words.
  await page.goto('./fold/cup?watch&tier=low');
  await expect(page.getByRole('link', { name: WATCH_WORDS.stop })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next' })).toHaveCount(0);
  // A software renderer plays the cup several times slower than a graphics card.
  await expect(page.getByRole('link', { name: WATCH_WORDS.done })).toBeVisible({
    timeout: process.env.CI ? 400_000 : 90_000,
  });
  expect(faults).toEqual([]);
});
