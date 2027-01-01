// The site's mark, drawn from the engine: a square sheet with the crane's own crease pattern, and
// on it the crane as the engine folds it flat, before its wings open.
//   npm run mark
// Writes into public/: mark.svg (the whole mark), favicon.svg (the cut for a browser's tab, too
// small for creases: the plain sheet and the crane in one tone), their PNG copies for a tab, a home
// screen and an installed site, and manifest.webmanifest. Writes the whole mark's shape into
// src/design/mark.json, from which a page draws it at any size (src/design/mark.ts), and the crease
// lattice, a ground for pages without a scene, into src/design/marks/lattice.svg.
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { markSvg, type MarkShape } from '../src/design/mark.ts';
import { LATTICE } from '../src/design/pages.ts';
import { indigo, palette, shape as shapes, type IndigoTone } from '../src/design/tokens.ts';
import { compile } from '../src/engine/compile.ts';
import { catalog } from '../src/models/index.ts';
import { NAMED_FILES } from '../src/offline/named.ts';
import { creasePattern, toFold } from '../src/print/foldFile.ts';
import { SITE_NAME } from '../src/siteName.ts';

const OUT = new URL('../public/', import.meta.url);
const SHAPE = new URL('../src/design/mark.json', import.meta.url);
const LATTICE_FILE = new URL('../src/design/marks/lattice.svg', import.meta.url);

/** How the mark is drawn. Lengths are in units of its box, which is `box` wide and high. */
const MARK = {
  box: 64,
  model: 'crane',
  /** The step whose flat state is drawn: the last before the wings open. */
  step: 'head',
  /** The whole mark: where the sheet lies, its edge and crease lines, and the crane's width and middle. */
  full: {
    sheet: { at: 7, side: 50, edge: 0.6 },
    crease: 0.35,
    crane: { width: 44, middle: [32, 33] },
  },
  /** The small cut: a larger sheet with a heavier edge, and the crane nearly as wide. */
  small: { sheet: { at: 3, side: 58, edge: 1.5 }, crane: { width: 54, middle: [32, 32] } },
  /** The maskable icon keeps the whole mark inside this share of its side. */
  safe: 0.8,
  /** How far from a named corner the engine's own may be, in sheet sides. */
  near: 1e-3,
} as const;

/**
 * The corners of the flat crane that its panels are drawn between, in sheet sides. Each is looked
 * up in the engine's state and must be there: a crane folded another way stops this script.
 */
const CORNERS = {
  apex: [0, 0.2929],
  wingL: [-0.1344, -0.0315],
  wingR: [0.1344, -0.0315],
  mid: [0, 0],
  bodyL: [-0.1173, -0.1173],
  bodyR: [0.1173, -0.1173],
  bodyC: [0, -0.1173],
  keel: [0, -0.2071],
  footL: [-0.091, -0.2495],
  footR: [0.091, -0.2495],
  neck: [-0.2643, 0.0147],
  crown: [-0.2943, 0.0037],
  beak: [-0.2912, -0.138],
  tail: [0.383, 0.1143],
} as const;
type Corner = keyof typeof CORNERS | 'chin';
/** The head's panel reaches this far along the neck's lower edge, from the foot to the neck's tip. */
const CHIN = 0.86;

/** The crane's panels from the lowest to the topmost, each with its tone in the whole mark. */
const PANELS: readonly (readonly [tone: IndigoTone, ...corners: Corner[]])[] = [
  ['ai', 'bodyL', 'footL', 'neck'],
  ['deep', 'neck', 'crown', 'beak', 'chin'],
  ['mid', 'bodyR', 'footR', 'tail'],
  ['deep', 'bodyL', 'bodyR', 'footR', 'keel', 'footL'],
  ['light', 'apex', 'wingL', 'bodyL', 'bodyC'],
  ['ai', 'apex', 'wingR', 'bodyR', 'bodyC'],
  ['deep', 'mid', 'bodyL', 'bodyR'],
];

/** The files' PNG copies: the cut they show, their side in pixels, and their ground. */
const PICTURES = [
  { file: 'favicon-32.png', cut: 'small', px: 32, ground: null, share: 1 },
  { file: 'apple-touch-icon.png', cut: 'full', px: 180, ground: palette.washi, share: 1 },
  { file: 'icon-192.png', cut: 'full', px: 192, ground: palette.washi, share: 1 },
  { file: 'icon-512.png', cut: 'full', px: 512, ground: palette.washi, share: 1 },
  { file: 'icon-maskable-512.png', cut: 'full', px: 512, ground: palette.washi, share: MARK.safe },
] as const;

type Point = readonly [number, number];
/** The parts of a FOLD file read here (src/print/foldFile.ts). */
interface FoldFile {
  vertices_coords: Point[];
  edges_vertices: [number, number][];
  edges_assignment: string[];
  file_frames: { frame_title: string; vertices_coords: Point[] }[];
}

const entry = catalog.find((e) => e.id === MARK.model);
if (!entry) throw new Error(`mark: the catalog has no ${MARK.model}`);
const { definition, meta } = await entry.load();
const model = compile(definition, meta);
const fold = toFold(model) as FoldFile;
const flat = fold.file_frames.find((f) => f.frame_title === MARK.step)?.vertices_coords;
if (!flat) throw new Error(`mark: the ${MARK.model} has no step "${MARK.step}"`);

/** A named corner as the engine has it. */
const corner = (name: keyof typeof CORNERS): Point => {
  const [x, y] = CORNERS[name];
  const found = flat.find((p) => Math.hypot(p[0] - x, p[1] - y) <= MARK.near);
  if (!found) throw new Error(`mark: the flat ${MARK.model} has no corner at ${name} (${x}, ${y})`);
  return found;
};
const at = Object.fromEntries(
  (Object.keys(CORNERS) as (keyof typeof CORNERS)[]).map((name) => [name, corner(name)]),
) as Record<Corner, Point>;
at.chin = [
  at.footL[0] + (at.neck[0] - at.footL[0]) * CHIN,
  at.footL[1] + (at.neck[1] - at.footL[1]) * CHIN,
];

const xs = Object.values(at).map((p) => p[0]);
const ys = Object.values(at).map((p) => p[1]);
const bounds = { x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)] };

/** Whether a panel's corners go round it counterclockwise, on a sheet whose y is up. */
const turnsLeft = (corners: readonly Corner[]): boolean =>
  corners.reduce((sum, name, i) => {
    const [x1, y1] = at[name];
    const [x2, y2] = at[corners[(i + 1) % corners.length]!];
    return sum + x1 * y2 - x2 * y1;
  }, 0) > 0;

const n = (value: number): string => String(Number(value.toFixed(2)));

/**
 * The crane's panels, `width` wide with the middle of its outline at `middle`, each with its
 * corners as an SVG polygon's points; the sheet's y is up.
 */
function panels(width: number, middle: Point): { tone: IndigoTone; points: string[] }[] {
  const scale = width / (bounds.x[1]! - bounds.x[0]!);
  const place = ([x, y]: Point): string =>
    `${n(middle[0] + (x - (bounds.x[0]! + bounds.x[1]!) / 2) * scale)},` +
    `${n(middle[1] - (y - (bounds.y[0]! + bounds.y[1]!) / 2) * scale)}`;
  return PANELS.map(([tone, ...corners]) => ({
    tone,
    points: (turnsLeft(corners) ? corners : corners.toReversed()).map((name) => place(at[name])),
  }));
}

/**
 * The crane in one tone. The panels are one shape, so that no hairline of the ground shows between
 * them; all are drawn the same way round, or one lying on another would cut a hole in it.
 */
const craneInOneTone = (width: number, middle: Point, tone: string): string =>
  `<path d="${panels(width, middle)
    .map((p) => `M${p.points.join('L')}Z`)
    .join('')}" fill="${tone}"/>`;

const sheet = ({ at: from, side, edge }: { at: number; side: number; edge: number }): string =>
  `<rect x="${from}" y="${from}" width="${side}" height="${side}" fill="${palette.washi}" ` +
  `stroke="${palette.stone}" stroke-width="${edge}"/>`;

/** Every crease of the pattern, on the sheet as the whole mark lays it, as one path. */
function creases(): string {
  const { at: from, side } = MARK.full.sheet;
  const place = ([x, y]: Point): string => `${n(from + x * side)} ${n(from + (1 - y) * side)}`;
  return fold.edges_vertices
    .filter((_, i) => fold.edges_assignment[i] !== 'B')
    .map(([a, b]) => `M${place(fold.vertices_coords[a]!)}L${place(fold.vertices_coords[b]!)}`)
    .join('');
}

const svg = (inside: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK.box} ${MARK.box}">${inside}</svg>\n`;

/** The whole mark's shape, as the pages draw it. */
const shape: MarkShape = {
  box: MARK.box,
  sheet: { at: MARK.full.sheet.at, side: MARK.full.sheet.side },
  edge: MARK.full.sheet.edge,
  crease: MARK.full.crease,
  creases: creases(),
  panels: panels(MARK.full.crane.width, MARK.full.crane.middle).map((p) => ({
    tone: p.tone,
    points: p.points.join(' '),
  })),
};

/**
 * The lattice's tile: the creases folded by the step `LATTICE.upToStep`, on four sheets, each the
 * mirror of its neighbors, with the sheets' own edges. Laid tile beside tile it has no seam: every
 * line that reaches a join is met there by its mirror image, and the script stops if one is not.
 */
function lattice(): string {
  const { sheetPx: side, upToStep, inkShare } = LATTICE;
  const pattern = creasePattern(model);
  /** The first step that folds along a crease; 0 for one no step folds. */
  const firstStep = (crease: number): number =>
    model.steps.findIndex((step) =>
      step.phases.some((ph) => (ph.to.angle.get(crease) ?? 0) !== 0),
    ) + 1;
  const lines = pattern.edges.flatMap(([a, b], i): [Point, Point][] => {
    const crease = pattern.edgeCrease[i];
    if (crease === null || crease === undefined) return [];
    const step = firstStep(crease);
    if (step < 1 || step > upToStep) return [];
    const [[x1, y1], [x2, y2]] = [pattern.vertices[a]!, pattern.vertices[b]!];
    return [
      [
        [x1, 1 - y1],
        [x2, 1 - y2],
      ],
    ];
  });
  const placed: [Point, Point][] = [];
  for (const i of [0, 1])
    for (const j of [0, 1]) {
      const flip = ([x, y]: Point): Point => [(i ? 2 - x : x) * side, (j ? 2 - y : y) * side];
      for (const [a, b] of lines) placed.push([flip(a), flip(b)]);
    }
  // Ends on a join, counted where they lie in the tile as it repeats.
  const inTile = (v: number): string => n(((v % (2 * side)) + 2 * side) % (2 * side));
  const onJoin = (v: number): boolean => Math.abs(v / side - Math.round(v / side)) < MARK.near;
  const ends = new Map<string, number>();
  for (const line of placed)
    for (const [x, y] of line)
      if (onJoin(x) || onJoin(y)) {
        const key = `${inTile(x)} ${inTile(y)}`;
        ends.set(key, (ends.get(key) ?? 0) + 1);
      }
  const alone = [...ends].filter(([, count]) => count < 2).map(([key]) => key);
  if (alone.length) throw new Error(`mark: the lattice's lines do not meet at ${alone.join('; ')}`);
  const d =
    placed.map(([a, b]) => `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`).join('') +
    `M0 0H${2 * side}M0 ${side}H${2 * side}M0 0V${2 * side}M${side} 0V${2 * side}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${2 * side}" height="${2 * side}" ` +
    `viewBox="0 0 ${2 * side} ${2 * side}"><path d="${d}" fill="none" ` +
    `stroke="${palette.stoneLight}" stroke-opacity="${inkShare}" stroke-width="${shapes.hairPx}"/></svg>\n`
  );
}

const small =
  sheet(MARK.small.sheet) +
  craneInOneTone(MARK.small.crane.width, MARK.small.crane.middle, indigo.ai);
/** A cut as a picture `px` a side: the whole mark's lines are held for that size. */
const cut = (name: 'full' | 'small', px: number): string =>
  name === 'full'
    ? markSvg(shape, px)
    : svg(small).replace('<svg ', `<svg width="${px}" height="${px}" `);

const icon = (px: number, maskable = false) => ({
  src: maskable ? 'icon-maskable-512.png' : `icon-${px}.png`,
  sizes: `${px}x${px}`,
  type: 'image/png',
  purpose: maskable ? 'maskable' : 'any',
});
/** Every address is read from where this file lies, so it is right in whichever folder the site is served. */
const manifest = {
  name: SITE_NAME,
  short_name: SITE_NAME,
  description: 'Fold along with real paper, step by step, in a quiet garden.',
  lang: 'en',
  start_url: '.',
  scope: '.',
  display: 'standalone',
  background_color: palette.washi,
  theme_color: palette.washi,
  icons: [icon(192), icon(512), icon(512, true)],
};

const texts: Record<string, string> = {
  'mark.svg': markSvg(shape) + '\n',
  'favicon.svg': svg(small),
  'manifest.webmanifest': JSON.stringify(manifest, null, 2) + '\n',
};

writeFileSync(SHAPE, JSON.stringify(shape, null, 2) + '\n');
writeFileSync(LATTICE_FILE, lattice());

const browser = await chromium.launch();
try {
  const written = new Set<string>();
  for (const [file, text] of Object.entries(texts)) {
    writeFileSync(new URL(file, OUT), text);
    written.add(file);
  }
  for (const { file, cut: name, px, ground, share } of PICTURES) {
    const page = await browser.newPage({ viewport: { width: px, height: px } });
    await page.setContent(
      `<body style="margin:0;display:grid;place-items:center;height:${px}px;` +
        `background:${ground ?? 'transparent'}">` +
        cut(name, px * share),
    );
    writeFileSync(new URL(file, OUT), await page.screenshot({ omitBackground: ground === null }));
    await page.close();
    written.add(file);
  }
  // The worker keeps these files by name (src/offline/named.ts): the two lists are one.
  const kept = new Set<string>(NAMED_FILES);
  const apart = [...written]
    .filter((f) => !kept.has(f))
    .concat(NAMED_FILES.filter((f) => !written.has(f)));
  if (apart.length)
    throw new Error(`mark: src/offline/named.ts and this script differ on ${apart.join(', ')}`);
  console.log(
    `mark: ${[...written].join(', ')} -> public/; the shape and the lattice -> src/design/`,
  );
} finally {
  await browser.close();
}
