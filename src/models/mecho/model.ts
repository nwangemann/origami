import { defineModel } from '../../engine/dsl/index.ts';
import { waterbombBase } from '../_bases/waterbombSteps.ts';

/** A front wing's first crease, degrees from the middle line: half of the 45° a side of the base spans. */
const MECHO_WING_DEG = 22.5;
/** The crease that turns the wing back out: half of that again, so its edge meets the first fold. */
const MECHO_WING_BACK_DEG = MECHO_WING_DEG / 2;
/** The head's crease, this far above the closed point, on a sheet of side 1. */
const MECHO_HEAD_AT = 0.17;
/** The point turns back down along a crease this far from its tip, so the head reaches past the edge. */
const MECHO_HEAD_TURN_AT = 0.11;

// The waterbomb base with its closed point O down and the colored side out, then pleated front wings.
// One wing is folded in and back out before the other: both in first would meet edge to edge.
export default defineModel('mecho', (m) => {
  /** A line from the base's closed point, in degrees counter-clockwise from rightward. */
  const ray = (deg: number) => m.lineAt(m.pt('O'), deg);
  /** A level line this far up the middle from the closed point, on the paper. */
  const level = (at: number) => m.lineAt(m.pt([0.5, 0.5 - at]), 0);
  m.start({ paper: 'square', side: 'front-up' });
  waterbombBase(m, 'down', {
    tip: 'Start with the colored side facing up; it becomes the outside of the butterfly.',
    helpers: { tip: true },
  });
  m.step(
    'right-in',
    'Fold the front layer’s right point in, so its lower edge lies along the middle.',
    m.fold(ray(90 - MECHO_WING_DEG), { side: 'right', layers: 'top' }),
  );
  m.step(
    'right-out',
    'Fold that edge back out to the fold you just made, for a pleated wing.',
    m.fold(ray(90 - MECHO_WING_BACK_DEG), { side: 'left', layers: 'top' }),
  );
  m.step(
    'left-in',
    'Fold the front layer’s left point in, so its lower edge lies along the middle.',
    m.fold(ray(90 + MECHO_WING_DEG), { side: 'left', layers: 'top' }),
  );
  m.step(
    'left-out',
    'Fold that edge back out to match the right wing.',
    m.fold(ray(90 + MECHO_WING_BACK_DEG), { side: 'right', layers: 'top' }),
  );
  m.step(
    'head-up',
    'Fold the bottom point up, all layers together, so it lands two thirds of the way to the top edge.',
    m.fold(level(MECHO_HEAD_AT), { side: 'below' }),
    { tip: 'The stack is thick here: press the crease firmly.' },
  );
  m.step(
    'head-down',
    'Fold the point back down so it reaches a little past the new bottom edge, for the head.',
    m.fold(level(MECHO_HEAD_TURN_AT), { side: 'above', layers: { through: [m.pt('O')] } }),
  );
});
