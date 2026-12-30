// The fold lines that stand while the paper rests before a step (`?rest=1`): the first phase's, as
// `stepPreview` gives them, and one for every flap the step folds after it. Pure.
import { isoEquals } from '../../engine/geom/iso.ts';
import { hasPreview, stepPreview, type FoldPreviewShape } from '../../engine/motion/preview.ts';
import { facetOf, rankOf, xfOf } from '../../engine/state.ts';
import type { FlatState, Model, Phase } from '../../engine/types.ts';
import { PREVIEW } from './numbers.ts';

/** The leaf of `rest` that the leaf `id` of a later state was cut from, or is. */
function leafAtRest(model: Model, rest: FlatState, id: number): number | null {
  let at: number | null = id;
  while (at !== null && !rest.xf.has(at)) at = facetOf(model.facets, at).parent;
  return at;
}

/**
 * A later phase of a step as if it came first, from the paper at rest before the step; null where
 * no true line can be drawn on that paper. The phase has to fold a flap (not unfold one) toward the
 * viewer, so that its line lies on the side in sight, and no phase before it may move that flap.
 */
function fromRest(model: Model, rest: FlatState, phase: Phase): Phase | null {
  const { transition: tr, op, from } = phase;
  if (op.kind !== 'fold' || tr.kind !== 'hinge' || tr.group.mv !== 'valley') return null;
  const xf: FlatState['xf'] = new Map();
  const rank: FlatState['rank'] = new Map();
  for (const id of from.leaves) {
    const leaf = leafAtRest(model, rest, id);
    if (leaf === null) return null;
    xf.set(id, xfOf(rest, leaf));
    rank.set(id, rankOf(rest, leaf));
  }
  if (!tr.group.moving.every((id) => isoEquals(xf.get(id)!, xfOf(from, id)))) return null;
  return { ...phase, from: { leaves: from.leaves, xf, rank, angle: new Map() } };
}

/** A standing line, and whether its arrow is drawn with it. */
export interface StandingLine {
  shape: FoldPreviewShape;
  arrow: boolean;
  /** False for an arrow that stands alone. */
  line?: boolean;
}

/** How far an arrow's head lies from its tail, meters. */
function travelOf({ arrow }: FoldPreviewShape): number {
  const n = arrow.length;
  return Math.hypot(arrow[n - 3]! - arrow[0]!, arrow[n - 1]! - arrow[2]!);
}

/** Every line and arrow of step `j` (0-based) on the paper at rest before it, in folding order. */
export function standingLines(
  model: Model,
  j: number,
  sheetMeters: number,
  baseMeters: number,
): StandingLine[] {
  if (!hasPreview(model, j)) return [];
  const step = model.steps[j]!;
  const lines = stepPreview(model, j, sheetMeters, baseMeters).map((shape) => ({
    shape,
    arrow: true,
  }));
  const arrowFrom = PREVIEW.standingArrowMinTravel * sheetMeters;
  const rest = step.phases[0]!.from;
  for (const phase of step.phases.slice(1)) {
    const alone = fromRest(model, rest, phase);
    if (!alone) continue;
    const steps = model.steps.with(j, { ...step, phases: [alone] });
    for (const shape of stepPreview({ ...model, steps }, j, sheetMeters, baseMeters))
      lines.push({ shape, arrow: travelOf(shape) >= arrowFrom });
  }
  return lines;
}
