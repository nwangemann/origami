// The petal that comes to lie on a model that has just been finished (docs/motion.md, "The petal
// that stays"). The finish lets it fall, once, and it goes when the paper moves or the page is left.
// It is kept here and not in the scene, since the same paper is drawn on by the page that follows
// (`src/state/passage.ts`), where the petal must be seen to go. Pure state, read per frame.
import { PETAL_REST } from '../design/pages.ts';
import { gardenStill } from './garden.ts';
import { requestRedraw } from './redraw.ts';

type Petal =
  | { phase: 'none' }
  /** `t`: seconds since the flourish began; the fall is `PETAL_REST.delayS` in. */
  | { phase: 'falls'; model: string; t: number }
  | { phase: 'lies'; model: string }
  /** `at`: when it let go, ms on the page's clock; `t`: how far its fall had come. */
  | { phase: 'goes'; model: string; t: number; at: number };

let petal: Petal = { phase: 'none' };

/** The petal as it is now. */
export const restingPetal = (): Readonly<Petal> => petal;

/** A model is finished: its petal comes, or with `still` (reduced motion) lies there at once. */
export function letPetalFall(model: string, still: boolean): void {
  petal = still ? { phase: 'lies', model } : { phase: 'falls', model, t: 0 };
}

/** Each frame while it falls. With motion reduced on the way it lies there at once. */
export function tickPetal(dtS: number): void {
  if (petal.phase !== 'falls') return;
  petal.t += dtS;
  if (gardenStill() || petal.t >= PETAL_REST.delayS + PETAL_REST.fallS) {
    petal = { phase: 'lies', model: petal.model };
  }
}

/** The paper moves, or its page is left: the petal lets go. One still out of sight never comes. */
export function sendPetalOff(): void {
  if (petal.phase !== 'falls' && petal.phase !== 'lies') return;
  const { model } = petal;
  const t = petal.phase === 'falls' ? petal.t : PETAL_REST.delayS + PETAL_REST.fallS;
  petal =
    gardenStill() || t < PETAL_REST.delayS
      ? { phase: 'none' }
      : { phase: 'goes', model, t, at: performance.now() };
  requestRedraw();
}

/** How far it has gone since it let go, 0 to 1. */
export function petalGone(): number {
  if (petal.phase !== 'goes') return 0;
  const u = (performance.now() - petal.at) / (PETAL_REST.goS * 1000);
  if (u >= 1) petal = { phase: 'none' };
  return Math.min(1, u);
}
