// When a fold comes to rest on the paper under it: told once for each fold that lands as the paper
// plays forward, for the sound of it. A drag along the steps line, a step back and a run through
// several steps are silent.
import { phaseStops } from '../engine/motion/timing.ts';
import type { PlayheadState } from '../engine/motion/playhead.ts';
import type { Model, Phase } from '../engine/types.ts';
import { SETTLE } from '../design/pages.ts';

/** A phase that ends with paper pressed on paper, or laid back on the stone. */
const lands = ({ transition: tr, op }: Phase): boolean =>
  tr.kind === 'global'
    ? tr.motion === 'turnOver'
    : tr.kind !== 'none' &&
      op.kind !== 'unfold' &&
      !(op.kind === 'foldUnfold' && op.part === 'unfold');

/** The playheads at which a fold of `model` lands, in order. */
function landingsOf(model: Model): number[] {
  return model.steps.flatMap(({ phases }, j) =>
    phases.some(lands) ? phaseStops(model, j).map((stop) => j + stop) : [],
  );
}

const live = {
  model: null as Model | null,
  landings: [] as number[],
  /** Folds up to this playhead have been told, or passed in silence. */
  told: 0,
};

let hear: (() => void) | null = null;

/** Who is told of a fold that lands; null when nobody is. */
export function onSettle(tell: (() => void) | null): void {
  hear = tell;
}

/** After the playhead has moved, once a frame: a few comparisons, and nothing at all unheard. */
export function watchSettling(model: Model | null, h: Readonly<PlayheadState>): void {
  if (!hear || !model) return;
  if (live.model !== model) {
    live.model = model;
    live.landings = landingsOf(model);
    live.told = h.p;
  }
  // The hand's own movement, and paper that goes back.
  if (h.scrubbing || h.v < 0 || h.p > h.target) {
    live.told = h.p;
    return;
  }
  // The eye sees a fold down a moment before its time is over: the sound begins with that.
  const reach = Math.min(h.target, h.p + h.v * SETTLE.leadSeconds);
  // Put somewhere else at once: another visit, or a step shown without its motion.
  if (Math.abs(h.p - live.told) > SETTLE.jump) live.told = h.p;
  if (reach <= live.told) return;
  const landed = live.landings.some((at) => at > live.told && at <= reach);
  live.told = reach;
  if (landed && h.rate <= SETTLE.fastest) hear();
}
