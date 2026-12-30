// The first page's stills: the view its scene opens on, small and soft, which the page shows from
// its first paint until the scene has faded in over it (src/index.css, `.landing`).
//   npm run shots -- --set=stills      (writes src/stills/<shape>-<state>.webp)
// scripts/shots.mjs brings the page to the opening view; this file takes the scene alone, without
// the words, and makes it small. A browser stretches it over the page again, which is the blur.
//
// One still a screen shape and a kind of visit: an upright phone (as its browser leaves it, and a long
// screen whole), an upright tablet, a wide screen and a phone held sideways; a first visit, which opens on the first view of the descent, and a return, which
// opens on the crane at rest. Run it again after any change to those views or to the garden's
// look: a build sees a missing still, not an old one.
//
// A model's page has stills of the same kind, `fold-<id>-<shape>.webp`: the unfolded sheet on the
// stone as the page opens on it, one a published model and screen shape (src/stills/index.ts).
// The same command writes them; run it again after adding a model or changing its paper.
//
// The chooser has two a model and shape (its shapes, and one more for a 16 to 9 screen),
// `choose-<id>-<shape>-<hand>.webp`: the finished model at
// rest, for a visitor who is `new` to the hand (the hint takes room under the model) and for one
// who has turned a model before (`known`: the eye stands nearer). They are larger, since there the
// model itself is the picture. With each goes the box the camera was fitted to (`src/stills/choose.json`), by
// which the page lays the still exactly under the model to come.
// `--only=<text>` makes only the stills whose file name holds the text (`--only=choose-swan`).
import { readFileSync, writeFileSync } from 'node:fs';
import { published } from '../src/models/index.ts';

/** The shapes, each shot at one size and kept `longPx` on its longer side. */
const STILL = {
  shapes: {
    // What a phone's browser leaves of its screen, and the whole of a long screen.
    upright: '402x714',
    long: '390x844',
    tall: '768x1024',
    wide: '1280x800',
    low: '844x390',
  },
  /** The chooser alone has one more, for screens of 16 to 9 (`CHOOSER_WIDER`, src/stills/shapes.ts). */
  chooseShapes: { wider: '1600x900' },
  longPx: 64,
  /** WebP quality, 0 to 1. */
  quality: 0.82,
  /** The chooser's stills: a model has to be known by its shape. */
  choose: { longPx: 480, quality: 0.6 },
};

/** The stills a build must hold. */
export const stillFiles = Object.keys(STILL.shapes).flatMap((shape) =>
  ['first', 'rest'].map((state) => `${shape}-${state}.webp`),
);

/** One page load a still: the first page's, then each model's opening view. */
export const stillJobs = [
  ...Object.entries(STILL.shapes).flatMap(([shape, size]) =>
    ['first', 'rest'].map((state) => ({
      landing: true,
      first: state === 'first',
      still: true,
      sizes: [size],
      dsf: 1,
      file: `src/stills/${shape}-${state}.webp`,
    })),
  ),
  ...published.flatMap(({ id }) =>
    Object.entries(STILL.shapes).map(([shape, size]) => ({
      model: id,
      playheads: ['0'],
      still: true,
      sizes: [size],
      dsf: 1,
      file: `src/stills/fold-${id}-${shape}.webp`,
    })),
  ),
  ...published.flatMap(({ id }) =>
    Object.entries({ ...STILL.shapes, ...STILL.chooseShapes }).flatMap(([shape, size]) =>
      ['new', 'known'].map((hand) => ({
        landing: true,
        at: `/choose?model=${id}`,
        known: hand === 'known',
        still: true,
        box: `${id}-${shape}-${hand}`,
        sizes: [size],
        dsf: 1,
        file: `src/stills/choose-${id}-${shape}-${hand}.webp`,
      })),
    ),
  ),
];

/** Runs in the page: the PNG made small, softened once with the edges held, as WebP in base64. */
async function shrink([png, long, quality]) {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
  const scale = long / Math.max(image.width, image.height);
  const [w, h] = [Math.round(image.width * scale), Math.round(image.height * scale)];
  // Halved until it is near the size, so that every pixel of the page counts.
  let from = image;
  let [fw, fh] = [image.width, image.height];
  while (fw / 2 >= w && fh / 2 >= h) {
    [fw, fh] = [Math.ceil(fw / 2), Math.ceil(fh / 2)];
    const half = new OffscreenCanvas(fw, fh);
    half.getContext('2d').drawImage(from, 0, 0, fw, fh);
    from = half;
  }
  const small = new OffscreenCanvas(w, h);
  const ctx = small.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(from, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  const at = (x, y) => (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4;
  for (const [dx, dy] of [
    [1, 0],
    [0, 1],
  ]) {
    const src = px.slice();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        for (let c = 0; c < 3; c++)
          px[at(x, y) + c] =
            (src[at(x - dx, y - dy) + c] + 2 * src[at(x, y) + c] + src[at(x + dx, y + dy) + c]) / 4;
  }
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  ctx.putImageData(data, 0, 0);
  const blob = await small.convertToBlob({ type: 'image/webp', quality });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}

const BOXES = new URL('../src/stills/choose.json', import.meta.url);

/**
 * Keeps where what the chooser's camera is fitted to lies in the still: the picture's size, then the
 * box, CSS px.
 */
async function keepBox(page, urls, name) {
  // The page's own copies of the modules: the addresses it asked for.
  const own = (path) => urls.find((u) => new URL(u).pathname === path);
  const { x, y, w, h } = await page.evaluate(
    async ([state, views, view]) => {
      const { hand, useChooser } = await import(state);
      const { eye } = await import(views);
      const { chooserFitPoints } = await import(view);
      if (!(hand.box.w > 0)) return hand.box;
      const { models, want } = useChooser.getState();
      const p = chooserFitPoints(models[want]).points;
      // The eye stands outside the scene: nothing else brings its matrices up to date.
      eye.updateMatrixWorld();
      const at = eye.position.clone();
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (let i = 0; i < p.length; i += 3) {
        at.set(p[i], p[i + 1], p[i + 2]).project(eye);
        [x0, x1] = [Math.min(x0, at.x), Math.max(x1, at.x)];
        [y0, y1] = [Math.min(y0, at.y), Math.max(y1, at.y)];
      }
      const [across, down] = [window.innerWidth / 2, window.innerHeight / 2];
      return {
        x: (x0 + 1) * across,
        y: (1 - y1) * down,
        w: (x1 - x0) * across,
        h: (y1 - y0) * down,
      };
    },
    [
      own('/src/state/chooser.ts'),
      own('/src/scene/cameraViews.ts'),
      own('/src/scene/chooserView.ts'),
    ],
  );
  if (!(w > 0 && h > 0)) throw new Error(`${name}: the chooser drew no model`);
  const { width, height } = page.viewportSize();
  const boxes = JSON.parse(readFileSync(BOXES, 'utf8'));
  boxes[name] = [width, height, ...[x, y, w, h].map((v) => Math.round(v * 10) / 10)];
  const lines = Object.keys(boxes)
    .toSorted()
    .map((k) => `  ${JSON.stringify(k)}: [${boxes[k].join(', ')}]`);
  writeFileSync(BOXES, `{\n${lines.join(',\n')}\n}\n`);
}

/**
 * Takes the page's scene alone, as it stands, into `file`. `box` names the chooser's still whose
 * model's box is kept too. Returns the file's size in bytes.
 */
export async function takeStill(page, file, urls, box) {
  if (box) await keepBox(page, urls, box);
  const { longPx, quality } = box ? STILL.choose : STILL;
  // The words, the veil under them and the still itself are not part of the picture.
  await page.addStyleTag({
    content:
      '.landing > :not(.landing-stage) { visibility: hidden !important }' +
      '.tutorial > :not(.tutorial-stage) { visibility: hidden !important }' +
      '.chooser > :not(.chooser-stage) { visibility: hidden !important }' +
      '.sound-way { visibility: hidden !important }' +
      '.landing::after { display: none !important }',
  });
  const png = (await page.screenshot()).toString('base64');
  const bytes = Buffer.from(await page.evaluate(shrink, [png, longPx, quality]), 'base64');
  writeFileSync(file, bytes);
  return bytes.length;
}
