import { defineModel } from '../../engine/dsl/index.ts';

/** The sheet lies with a long edge toward the folder, this much longer than it is wide. */
const ROWBOAT_LENGTH = 7 / 5;
/** The height of the sheet's middle, where the keel falls, in widths of the sheet. */
const ROWBOAT_KEEL = 1 / 2;
/** The strip turned down along each side, in widths of the sheet. */
const ROWBOAT_RIM = 1 / 20;
/**
 * How far along the keel each corner's crease starts. With the strip it makes up half the sheet, so
 * the corners reach the strip's crease: with smaller ones the boat could not open without stretching.
 */
const ROWBOAT_CORNER = ROWBOAT_KEEL - ROWBOAT_RIM;
/** As the boat opens, each side leans out by this much, degrees. */
const ROWBOAT_LEAN_DEG = 15;

// Back-up (white) sheet. The sheet is a mirror image, so A is at the bottom right and B at the bottom
// left. The first fold lays the half with A and B in front of the half with C and D.
export default defineModel('rowboat', (m) => {
  const level = (v: number) => m.line(m.pt([0, v]), m.pt([ROWBOAT_LENGTH, v]));
  const corner = (end: number, inward: 1 | -1) =>
    m.fold(m.line(m.pt([end + inward * ROWBOAT_CORNER, ROWBOAT_KEEL]), m.pt([end, ROWBOAT_RIM])), {
      side: m.pt([end, ROWBOAT_KEEL]),
    });
  // Drawn from left to right as seen, so the turn raises the side above it.
  const keel = m.line(
    m.pt([ROWBOAT_LENGTH - ROWBOAT_CORNER, ROWBOAT_KEEL]),
    m.pt([ROWBOAT_CORNER, ROWBOAT_KEEL]),
  );
  m.start({ paper: { width: ROWBOAT_LENGTH, height: 1 }, side: 'back-up' });
  m.step(
    'half',
    'Fold the bottom edge up to meet the top edge.',
    m.fold(m.lineAt(m.pt('O'), 0), { side: 'below' }),
    {
      tip: 'Start with the white side facing up and a long edge toward you.',
      helpers: { tip: true },
    },
  );
  m.step(
    'corners',
    'Fold the two bottom corners up, until the side edges lie level just below the top edge.',
    [corner(0, 1), corner(ROWBOAT_LENGTH, -1)],
    { tip: 'Leave a narrow strip free above them.', helpers: { tip: true } },
  );
  m.step(
    'front-rim',
    'Fold the front layer’s top strip down over the two corners, to hold them.',
    m.fold(level(ROWBOAT_RIM), { side: 'above', layers: 'top' }),
  );
  m.step(
    'back-rim',
    'Fold the back layer’s top strip down behind, to match.',
    m.fold(level(1 - ROWBOAT_RIM), { side: 'above', mv: 'mountain' }),
  );
  m.step(
    'open',
    'Stand the boat on its folded edge and gently part the two sides.',
    m.shape({
      creases: [],
      root: m.pt([ROWBOAT_LENGTH / 2, ROWBOAT_KEEL - 0.1]),
      turn: { line: keel, angle: 90 },
      mouth: { line: keel, lean: ROWBOAT_LEAN_DEG },
    }),
  );
});
