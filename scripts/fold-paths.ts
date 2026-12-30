// The paths between models: each published model's `next` (src/models/site.ts), held to what is
// true. A `next` names a published model and no path comes round to where it began; its words are 22
// at most; and where it gives a `step`, the model's last flat state is the same folded sheet as the
// other model after that step, the same side colored. Run by scripts/validate-models.ts.
//
// Two states are the same folded sheet when the same creases lie folded in them: each crease as a
// line on a unit sheet with valley or mountain, collinear pieces joined, compared with the sheet
// turned round. A mirror image, or the same folds with the paper's other side colored, is not the
// paper in the visitor's hand, and no `step` may rest on one.
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import type { FlatState, Model } from '../src/engine/types.ts';
import { published } from '../src/models/index.ts';
import type { ModelSite } from '../src/models/site.ts';

/** The longest a path's words may be. */
const MAX_WORDS = 22;
/** Within this of 180° a crease lies folded, degrees. */
const FLAT_DEG = 1;
const round = (x: number): number => Math.round(x * 1e5) / 1e5 + 0;

/** A folded crease on the unit sheet: its ends, and +1 for a valley, -1 for a mountain. */
type Fold = readonly [ax: number, ay: number, bx: number, by: number, mv: number];

/** The symmetries of a unit square; the first four keep a longer sheet's sides where they are. */
const SYMMETRIES: readonly ((x: number, y: number) => [number, number])[] = [
  (x, y) => [x, y],
  (x, y) => [1 - x, y],
  (x, y) => [x, 1 - y],
  (x, y) => [1 - x, 1 - y],
  (x, y) => [y, x],
  (x, y) => [1 - y, x],
  (x, y) => [y, 1 - x],
  (x, y) => [1 - y, 1 - x],
];

function box(model: Model): { x: number; y: number; w: number; h: number } {
  const xs = model.sheet.map((p) => p[0]);
  const ys = model.sheet.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** The creases folded flat in a state, on the unit sheet. */
function foldsOf(model: Model, state: FlatState): Fold[] {
  const { x, y, w, h } = box(model);
  return model.creases.flatMap((c): Fold[] => {
    const angle = state.angle.get(c.id);
    if (angle === undefined || Math.abs(Math.abs(angle) - 180) > FLAT_DEG) return [];
    return [
      [(c.a[0] - x) / w, (c.a[1] - y) / h, (c.b[0] - x) / w, (c.b[1] - y) / h, Math.sign(angle)],
    ];
  });
}

/** One text for a set of folds under a symmetry, seen from the front (1) or the back (-1). */
function written(folds: readonly Fold[], symmetry: number, side: number): string {
  const lines = new Map<string, [number, number][]>();
  for (const [ax0, ay0, bx0, by0, mv] of folds) {
    const [ax, ay] = SYMMETRIES[symmetry]!(ax0, ay0);
    const [bx, by] = SYMMETRIES[symmetry]!(bx0, by0);
    const length = Math.hypot(bx - ax, by - ay);
    let dx = (bx - ax) / length;
    let dy = (by - ay) / length;
    if (dx < -1e-9 || (Math.abs(dx) < 1e-9 && dy < 0)) [dx, dy] = [-dx, -dy];
    const offset = ay * dx - ax * dy;
    const ta = ax * dx + ay * dy;
    const tb = bx * dx + by * dy;
    const key = `${round(dx)},${round(dy)},${round(offset)},${mv * side}`;
    const spans = lines.get(key) ?? [];
    spans.push([Math.min(ta, tb), Math.max(ta, tb)]);
    lines.set(key, spans);
  }
  return [...lines]
    .map(([key, spans]) => {
      const joined: [number, number][] = [];
      for (const span of spans.toSorted((p, q) => p[0] - q[0])) {
        const last = joined.at(-1);
        if (last && span[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], span[1]);
        else joined.push([span[0], span[1]]);
      }
      return `${key}:${joined.map(([a, b]) => `${round(a)}-${round(b)}`).join('+')}`;
    })
    .toSorted()
    .join('|');
}

/**
 * How two flat states, each of its own model, are the same folded sheet: every way that fits, as
 * `turned` (the sheet turned round, the same side colored), `mirrored` (its mirror image, the same
 * side colored) or `other side` (the same folds with the paper's other side colored).
 */
export function matchesOf(a: Model, sa: FlatState, b: Model, sb: FlatState): string[] {
  if (sa.shape || sb.shape) return [];
  const ba = box(a);
  const bb = box(b);
  const fa = foldsOf(a, sa);
  const fb = foldsOf(b, sb);
  if (fa.length === 0 || fb.length === 0) return [];
  if (Math.abs(ba.h / ba.w - bb.h / bb.w) > 1e-6) return [];
  const mine = written(fa, 0, 1);
  const square = Math.abs(ba.w - ba.h) < 1e-9;
  const found = new Set<string>();
  for (const k of square ? [0, 3, 5, 6, 1, 2, 4, 7] : [0, 3, 1, 2])
    for (const side of [1, -1])
      if (written(fb, k, side) === mine)
        // A mirror seen from the back is a turn of the sheet with its other side colored.
        found.add(side === -1 ? 'other side' : TURNS.has(k) ? 'turned' : 'mirrored');
  return [...found];
}

/** The symmetries that turn the sheet without mirroring it. */
const TURNS = new Set([0, 3, 5, 6]);

/** A model's last state that lies flat: the finished one, or the one before it opens. */
function lastFlat(model: Model): FlatState {
  return model.states.findLast((s) => !s.shape) ?? model.states[0]!;
}

/** Every fault in the published models' paths, one line each; `compiled` holds each model by id. */
export async function pathFaults(
  root: string,
  compiled: ReadonlyMap<string, Model>,
): Promise<string[]> {
  const faults: string[] = [];
  const next = new Map<string, string>();
  const ids = new Set(published.map((e) => e.id));
  for (const id of ids) {
    const file = pathToFileURL(join(root, `src/models/${id}/site.ts`)).href;
    const site = ((await import(file)) as { default: ModelSite }).default;
    if (site.next === 'none') continue;
    const { to, step, why } = site.next;
    if (!ids.has(to) || to === id) {
      faults.push(`${id}: its next, '${to}', is not another published model`);
      continue;
    }
    next.set(id, to);
    const words = why.trim().split(/\s+/).length;
    if (words > MAX_WORDS) faults.push(`${id}: its next has ${words} words, ${MAX_WORDS} at most`);
    if (step === undefined) continue;
    const from = compiled.get(id);
    const target = compiled.get(to);
    const state = target?.states[step];
    if (!from || !target || !state || step < 1 || step >= target.steps.length)
      faults.push(`${id}: its next opens '${to}' at step ${step}, which it cannot`);
    else if (!matchesOf(from, lastFlat(from), target, state).includes('turned'))
      faults.push(`${id}: lying flat it is not the folded sheet of '${to}' after step ${step}`);
  }
  for (const start of next.keys()) {
    const seen = new Set([start]);
    for (let at = next.get(start); at; at = next.get(at)) {
      if (seen.has(at)) {
        if (at === start) faults.push(`${start}: its path comes round to itself`);
        break;
      }
      seen.add(at);
    }
  }
  return faults;
}
