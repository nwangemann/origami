// The lines the meshes are cut along so that paper can bend where a motion bends it. The coarse
// mesh of a phase takes that phase's own; the drawn mesh, one for the whole model, takes every
// phase's. Pure engine code.
import { applyLine, invert } from '../geom/iso.ts';
import { lineThrough } from '../geom/line.ts';
import { xfOf } from '../state.ts';
import type { Line, Model, Phase } from '../types.ts';
import { isPrepared, phaseView } from './coarse.ts';
import type { FacetCuts } from './guide.ts';
import { guidePlay } from './guides.ts';
import { gridOf } from './shapes.ts';

/**
 * The cuts a phase's coarse mesh is made with (paper space, per facet of its view): a guide's
 * bends. A solved phase has none.
 */
export const motionCuts = (viewModel: Model, viewPhase: Phase): FacetCuts =>
  guidePlay(viewModel, viewPhase)?.cuts ?? new Map();

/**
 * Per final leaf, the lines (paper space) the drawn mesh is cut along so it can bend where a
 * motion bends it: a guide's bends, for every guided phase, and the bends of a shape that opens a
 * mouth.
 */
export function drawnCuts(model: Model): Map<number, Line[]> {
  const out = new Map<number, Line[]>();
  for (const phase of model.steps.flatMap((s) => s.phases)) {
    for (const b of phase.to.bends ?? [])
      out.set(b.facet, [...(out.get(b.facet) ?? []), lineThrough(b.a, b.b)]);
    if (!isPrepared(phase.transition)) continue;
    const view = phaseView(model, phase);
    for (const [id, segs] of motionCuts(view.model, view.phase)) {
      const slot = view.model.finalLeaves.indexOf(id);
      for (const leaf of view.members[slot] ?? []) {
        out.set(leaf, [...(out.get(leaf) ?? []), ...segs.map(([a, b]) => lineThrough(a, b))]);
      }
    }
  }
  return out;
}

/**
 * Per final leaf that bends as a shape opens (a mouth), a grid of lines (paper space) no coarser than `edge`
 * to cut its strips along: the same lines for every strip, so neighbors meet point for point.
 */
export function bentGrids(model: Model, edge: number): Map<number, Line[]> {
  const out = new Map<number, Line[]>();
  for (const { transition: tr, from } of model.steps.flatMap((s) => s.phases)) {
    const lines = tr.kind === 'open' ? gridOf(tr, model.facets, from, edge) : null;
    if (!lines) continue;
    for (const id of from.leaves) {
      const back = invert(xfOf(from, id));
      out.set(
        id,
        lines.map((l) => applyLine(back, l)),
      );
    }
  }
  return out;
}
