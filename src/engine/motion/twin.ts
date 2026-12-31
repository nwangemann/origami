// The guided twin squash: a square pocket, slit down its middle, opens into a rectangle, as the
// small squares of a triple blintz do. Every facet is rigid at every moment. Pure engine code.
//
// Each half of the pocket is a squash fold (`squash.ts`): its outer layer turns about the pocket's
// edge, which opens, and the layer under the pocket turns over the line through the pocket's two
// side corners. The two squashes are mirror images in the plane square to that line through its
// middle, and the layer that turns over is the back layer's end of both: it turns by one angle
// about one line in each, so they agree on it at every moment. The mirror plane parts the halves:
// each keeps to its own side, so they meet only at the point of the slit that lies in it.
import { SNAP } from '../constants.ts';
import { apply, det } from '../geom/iso.ts';
import { facetOf, xfOf } from '../state.ts';
import * as TWIN from '../twinConstants.ts';
import type { Model, Phase, Vec2 } from '../types.ts';
import type { Guide } from './guide.ts';
import {
  frontOf,
  movedGroups,
  squashFrames,
  squashPoint,
  squashPose,
  squashRig,
  type SquashRig,
} from './squash.ts';
import { BY_NORMAL } from './stacking.ts';

/** Tolerance on places and directions read from the two rigs. */
const FIT = SNAP * 10;

/** The two squashes, ready to move. */
type TwinRig = readonly [SquashRig, SquashRig];

/** The back layer's crease of a squash, a unit vector in the plane from its vertex. */
const backOf = ({ n, e, alpha }: SquashRig): Vec2 => [
  Math.cos(alpha) * n[0] + Math.sin(alpha) * e[0],
  Math.cos(alpha) * n[1] + Math.sin(alpha) * e[1],
];

/**
 * The twin's rig for a phase on its view's facets (`coarse.ts`), or null when the phase is not
 * one: a `collapse` in which five rigid parts move, two squashes that share the part mirrored in
 * the line between their vertices. The guide refuses halves that are not mirror images, a crease
 * that joins one half to the other, and a half that would cross the plane between them.
 */
function findTwin(model: Model, phase: Phase): TwinRig | null {
  if (phase.op.kind !== 'collapse') return null;
  const { groups, still } = movedGroups(phase);
  if (groups.length !== 5 || still.length === 0) return null;
  const turned = groups.filter((g) => det(g.move) > 0);
  const mirrored = groups.filter((g) => det(g.move) < 0);
  if (turned.length !== 2 || mirrored.length !== 3) return null;
  const fronts = turned.map((end) => frontOf(model, phase, end, mirrored));
  const [first, second] = fronts;
  if (!first || !second || first === second) return null;
  const back = mirrored.find((g) => g !== first && g !== second)!;
  const [a, b] = turned.map((end, k) => squashRig(model, phase, still, fronts[k]!, end, back));
  if (!a || !b) return null;

  // Mirror images: one angle, one side of the paper, and vertices that face each other along the
  // line the shared layer turns about.
  if (Math.abs(a.alpha - b.alpha) > FIT || a.up !== b.up) return null;
  const [toB, toA] = [backOf(a), backOf(b)];
  const span: Vec2 = [b.o[0] - a.o[0], b.o[1] - a.o[1]];
  const width = Math.hypot(span[0], span[1]);
  if (width <= FIT) return null;
  if (Math.hypot(span[0] / width - toB[0], span[1] / width - toB[1]) > FIT) return null;
  if (Math.hypot(toA[0] + toB[0], toA[1] + toB[1]) > FIT) return null;
  // The feet mirror each other in the plane square to that line.
  const along = (v: Vec2): number => v[0] * toB[0] + v[1] * toB[1];
  const across = (v: Vec2): number => v[0] * toB[1] - v[1] * toB[0];
  if (Math.abs(along(a.n) + along(b.n)) > FIT || Math.abs(across(a.n) - across(b.n)) > FIT)
    return null;

  // No crease joins the two halves but through the shared layer.
  const half = new Map<number, number>();
  turned.forEach((end, k) => {
    for (const id of [...end.ids, ...fronts[k]!.ids]) half.set(id, k);
  });
  for (const { facets } of model.creases) {
    const [p, q] = [half.get(facets[0]), half.get(facets[1])];
    if (p !== undefined && q !== undefined && p !== q) return null;
  }

  // Each half keeps to its side of the plane between them, at every moment checked.
  const rigs: TwinRig = [a, b];
  const middle: Vec2 = [(a.o[0] + b.o[0]) / 2, (a.o[1] + b.o[1]) / 2];
  for (const [id, k] of half) {
    // Toward the half's own vertex from the middle.
    const sign = k === 0 ? -1 : 1;
    for (const p of facetOf(model.facets, id).poly) {
      const q = apply(xfOf(phase.from, id), p);
      for (let i = 0; i <= TWIN.TWIN_CHECKS; i++) {
        const at = squashPoint(rigs[k]!, id, q, (Math.PI * i) / TWIN.TWIN_CHECKS);
        if (sign * along([at[0]! - middle[0], at[1]! - middle[1]]) < -FIT) return null;
      }
    }
  }
  return rigs;
}

/** The guide's record. Each facet is stacked by its own normal. */
export const twinSquash: Guide<TwinRig> = {
  name: 'twinSquash',
  find: findTwin,
  // Rigid facets and no bends: nothing to cut.
  cuts: () => new Map(),
  frames: squashFrames,
  exact: squashPose,
  stacking: () => BY_NORMAL,
  durationMs: TWIN.TWIN_MS,
  numbers: TWIN,
};
