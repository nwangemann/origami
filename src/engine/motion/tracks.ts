// Motion tracks (docs/adr/0006-motion-tracks.md). Every phase with motion is played by exactly
// one track, of one of three families:
// - rigid: a turn-over, a rotation, hinges, a shape of rigid flaps; forward kinematics each frame;
// - guided: an authored guide of rigid bodies and bends, exact at any moment (the records
//   of `guides.ts`, and the mouth of `mouth.ts`);
// - solved: the position-based solver, the last resort.
// The engine chooses: the classifier finds the rigid tracks from a phase's two states
// (`classify.ts`), and of the phases it leaves, `chooseTracks` gives every one a guide applies to
// to that guide and the rest to the solver. Pure engine code.
import type { Model, Phase } from '../types.ts';
import { guideFor, guideStacking } from './guides.ts';
import { BY_NORMAL, type StackRule } from './stacking.ts';

export { isPrepared } from './coarse.ts';

/**
 * Chooses between the guides and the solver for every phase the classifier left to them, once a
 * model's states are on its final facets: a guide wherever one applies, the solver otherwise. A
 * step's `track` hint overrides the order, and a hint that names a guide where none applies is
 * an error. Rewrites the phases' transitions; call it before anything reads them.
 */
export function chooseTracks(model: Model): void {
  // The guides read a phase on the facets it has at that moment (`coarse.ts`), which is kept per
  // phase: they are asked on a copy, so nothing is kept for a phase whose class is not yet set.
  const probe: Model = {
    ...model,
    steps: model.steps.map((s) => ({ ...s, phases: s.phases.map((p) => ({ ...p })) })),
  };
  model.steps.forEach((step, j) =>
    step.phases.forEach((phase, i) => {
      if (phase.transition.kind !== 'solved') return;
      const hint = phase.solve?.track;
      const guide = hint === 'solved' ? null : guideFor(probe, probe.steps[j]!.phases[i]!);
      if (guide) phase.transition = { kind: 'guided', guide: guide.name };
      else if (hint === 'guided') {
        throw new Error(
          `${model.id}, step ${j + 1} '${step.id}': solve names the guided track, but no guide ` +
            `applies to its '${phase.op.kind}'. Remove the hint, and the solver plays it`,
        );
      }
    }),
  );
}

/**
 * The stacking rule (`stacking.ts`) a guided or solved phase is played with, as its track names
 * it, for a layout's slots (`facets`, with each slot's height in the phase's two states).
 */
export function stackingOf(
  model: Model,
  phase: Phase,
  facets: readonly number[],
  hFrom: Float64Array,
  hTo: Float64Array,
): StackRule {
  return guideStacking(model, phase, facets, hFrom, hTo) ?? BY_NORMAL;
}
