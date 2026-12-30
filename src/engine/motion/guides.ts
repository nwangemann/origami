// The guides, in the order they are asked, and what the engine asks of them. A new guide is one
// record (`guide.ts`) in its own file and one entry in `GUIDES`. Pure engine code.
//
// The engine plays a phase from a guide whenever one applies to it (`chooseTracks` in `tracks.ts`;
// the compiled phase is then `guided`), on ideal paper: a guide is written as rigid bodies and
// bends, on the coarse mesh cut along the lines where the paper bends. Nothing is solved, so every
// frame keeps the paper's lengths. Playback gives the layers their heights by the stacking rule the
// guide names, and the motion is judged as it is drawn.
import type { Model, Phase } from '../types.ts';
import { baseCollapse } from './base.ts';
import { reverseBook } from './book.ts';
import { phaseView } from './coarse.ts';
import type { FacetCuts, Guide } from './guide.ts';
import type { PbdMesh } from './pbdMesh.ts';
import { pullPoints } from './pull.ts';
import { slideTuck } from './slide.ts';
import { reverseInside, reverseOutside } from './soft.ts';
import type { StackRule } from './stacking.ts';
import { squashFold } from './squash.ts';
import { tuckGuide } from './tuck.ts';
import { twinSquash } from './twin.ts';
import { windmillCollapse } from './windmill.ts';

/** Every guide, in the order they are asked: the first that applies to a phase plays it. */
export const GUIDES: readonly Guide[] = [
  reverseInside,
  reverseOutside,
  reverseBook,
  tuckGuide,
  slideTuck,
  baseCollapse,
  squashFold,
  twinSquash,
  windmillCollapse,
  pullPoints,
];

/** The guide a compiled phase names. */
export function guideNamed(name: string): Guide {
  const guide = GUIDES.find((g) => g.name === name);
  if (!guide) throw new Error(`no guide is named '${name}'`);
  return guide;
}

/** The first guide that applies to a phase of `model`, or null when none does. */
export function guideFor(model: Model, phase: Phase): Guide | null {
  const view = phaseView(model, phase);
  return GUIDES.find((g) => g.find(view.model, view.phase) !== null) ?? null;
}

const rigs = new WeakMap<Phase, { guide: Guide; rig: unknown } | null>();

/** The guide of a guided phase with its rig, on the phase's view, or null. Kept per phase. */
function riggedGuide(model: Model, phase: Phase): { guide: Guide; rig: unknown } | null {
  const kept = rigs.get(phase);
  if (kept !== undefined) return kept;
  const tr = phase.transition;
  const guide = tr.kind === 'guided' ? guideNamed(tr.guide) : null;
  const rig = guide?.find(model, phase) ?? null;
  const out = guide && rig !== null ? { guide, rig } : null;
  rigs.set(phase, out);
  return out;
}

/** What a guide plays for one phase: the fields of its record (`guide.ts`), given the rig. */
export interface GuidePlay {
  cuts: FacetCuts;
  count?: number;
  frames: (mesh: PbdMesh, frames: number) => Float32Array;
  exact?: (mesh: PbdMesh) => (t: number, out: Float64Array) => void;
}

/** What the guide of a phase plays, on its view's facets (`coarse.ts`), or null without a guide. */
export function guidePlay(viewModel: Model, viewPhase: Phase): GuidePlay | null {
  const found = riggedGuide(viewModel, viewPhase);
  if (!found) return null;
  const { guide, rig } = found;
  return {
    cuts: guide.cuts(rig),
    ...(guide.count === undefined ? {} : { count: guide.count }),
    frames: (mesh, n) => guide.frames(rig, viewPhase, mesh, n),
    ...(guide.exact ? { exact: (mesh: PbdMesh) => guide.exact!(rig, viewPhase, mesh) } : {}),
  };
}

/**
 * The stacking rule a guided phase is played with, for a layout's slots (`facets`, with each
 * slot's height in the phase's two states), or null when the phase has no guide.
 */
export function guideStacking(
  model: Model,
  phase: Phase,
  facets: readonly number[],
  hFrom: Float64Array,
  hTo: Float64Array,
): StackRule | null {
  const view = phaseView(model, phase);
  const found = riggedGuide(view.model, view.phase);
  if (!found) return null;
  const leaves = (ids: Iterable<number>): Set<number> =>
    new Set([...ids].flatMap((id) => view.members[view.model.finalLeaves.indexOf(id)] ?? []));
  const { from, to } = phase;
  return found.guide.stacking(found.rig, { model, from, to, facets, hFrom, hTo, leaves });
}
