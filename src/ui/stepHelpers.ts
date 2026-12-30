// Which helpers the card offers for the step it shows, kept apart from the
// component so it has no JSX.
import { useMemo } from 'react';
import { modelHelpers } from '../engine/complexity.ts';
import { stepMovers } from '../engine/motion/focus.ts';
import { phaseStops } from '../engine/motion/timing.ts';
import type { Model } from '../engine/types.ts';
import { endsFlat } from '../print/flatDrawing.ts';

/** The helpers one step offers. */
export interface OfferedHelpers {
  watchSlowly: boolean;
  /** The tip line's text, when the step has one and its band shows it. */
  tip: string | null;
  /** Only when the step leaves some paper still: with every layer moving there is nothing to see through. */
  xray: boolean;
  altAngle: boolean;
  /** The step's parts for "Step through"; 0 when it plays as one. */
  parts: number;
  /** "Check your paper": only when the step leaves the paper flat. */
  paper: boolean;
}

/** Whether a step has anything for Help to open. */
export const offersAny = (h: OfferedHelpers): boolean =>
  h.watchSlowly || h.xray || h.altAngle || h.parts > 0 || h.paper;

const NONE: OfferedHelpers = {
  watchSlowly: false,
  tip: null,
  xray: false,
  altAngle: false,
  parts: 0,
  paper: false,
};

/** Every step's offered helpers, from its band and the script's overrides. */
export function offeredHelpers(model: Model): OfferedHelpers[] {
  const flags = modelHelpers(model);
  return model.steps.map((step, j) => {
    const f = flags[j]!;
    const moving = stepMovers(model, j).size;
    const parts = f.stepThrough ? phaseStops(model, j).length : 0;
    return {
      watchSlowly: f.watchSlowly,
      tip: f.tip ? (step.tip ?? null) : null,
      xray: f.xray && moving > 0 && moving < model.finalLeaves.length,
      altAngle: f.altAngle,
      parts: parts > 1 ? parts : 0,
      paper: endsFlat(model, j),
    };
  });
}

/** The helpers of step k (1-based); none at the bare sheet. */
export function useOfferedHelpers(model: Model, k: number): OfferedHelpers {
  const all = useMemo(() => offeredHelpers(model), [model]);
  return all[k - 1] ?? NONE;
}
