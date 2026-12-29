import { defineModel } from '../../engine/dsl/index.ts';
import { waterbombBase } from '../_bases/waterbombSteps.ts';

/** A front wing's crease, degrees from the middle line: under 22.5°, so the wing crosses the middle. */
const OCHO_WING_DEG = 15;
/** The head's crease, this far above the closed point, on a sheet of side 1. */
const OCHO_HEAD_AT = 0.17;
/** The point turns back down along a crease this far from its tip, so the head reaches past the edge. */
const OCHO_HEAD_TURN_AT = 0.11;

// The waterbomb base with its closed point O down and the colored side out, then crossed front wings.
export default defineModel('ocho', (m) => {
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
    'right-wing',
    'Fold the front layer’s right point in, so its lower edge passes a little beyond the middle.',
    m.fold(ray(90 - OCHO_WING_DEG), { side: 'right', layers: 'top' }),
    {
      tip: 'Crease from the bottom point, two thirds of the way over from the slanted right edge to the middle.',
      // Placed by eye, so the tip is offered whatever the score.
      helpers: { tip: true },
    },
  );
  m.step(
    'left-wing',
    'Fold the left point in across it to match.',
    m.fold(ray(90 + OCHO_WING_DEG), { side: 'left', layers: 'top' }),
  );
  m.step(
    'head-up',
    'Fold the bottom point up, all layers together, so it lands two thirds of the way to the top edge.',
    m.fold(level(OCHO_HEAD_AT), { side: 'below' }),
    { tip: 'The stack is thick here: press the crease firmly.' },
  );
  m.step(
    'head-down',
    'Fold the point back down so it reaches a little past the new bottom edge, for the head.',
    m.fold(level(OCHO_HEAD_TURN_AT), { side: 'above', layers: { through: [m.pt('O')] } }),
  );
});
